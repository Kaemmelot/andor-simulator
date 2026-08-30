/* ============================================================================
   THROWAWAY SPIKE — for issue 17, "Performance budget".
   NOT production code. The rules are implemented to the fidelity a *cost*
   measurement needs, not to the fidelity the real engine needs.

   What is faithful (because it drives the cost):
     - the round is the nested loops GAME_RULES.md 1.1 describes, inside a
       generator that suspends by returning (03 ruling 1 and 2);
     - the wizard's flip is offered after EVERY die (01's finding), which is
       the dominant yield source;
     - `expectations` is exact enumeration, memoised at module level keyed by
       row shape (04), and the memo key is built by string concatenation on
       every call, hit or miss — the real implementation would too;
     - the archer stops by backward induction, not the naive 3.5 rule (04);
     - `itemsPolicy: auto` runs the projection against the creature's exact
       expectation before every brew and herb decision (04);
     - yields carry a PLAIN INTEGER, never a fresh object (03 ruling 3):
       `dp = kind * 100 + heroIndex`.

   What is deliberately approximate (does not change the cost shape):
     - the dragon card table is five cards x three sections of representative
       effect shapes, not 13's exact vocabulary;
     - "best gain still available this round" uses the whole-row expectation
       for the current hero's remaining dice instead of conditioning on his
       kept prefix — same enumeration, same memo traffic;
     - validation, i18n, persistence and the decision-log rationale union are
       absent. The log is a flat push when enabled, to price the allocation.
   ========================================================================= */

'use strict';

/* ---------------------------------------------------------------- PRNG ---- */
/* mulberry32: one uint32 of state, so the state is trivially serialisable. */

function rngNew(seed) { return { s: seed >>> 0 }; }

function rngNext(r) {
  r.s = (r.s + 0x6D2B79F5) >>> 0;
  let t = r.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function rngInt6(r) { return (rngNext(r) * 6) | 0; }

/* ---------------------------------------------------------------- dice ---- */

var FACES = [
  [1, 2, 3, 4, 5, 6],          // 0 = d6
  [6, 6, 8, 10, 10, 12]        // 1 = large black die
];

function rollDie(rng, type) { return FACES[type][rngInt6(rng)]; }

function opposite(type, v) {
  if (type === 0) return 7 - v;
  if (v === 6) return 10;
  if (v === 10) return 6;
  if (v === 8) return 12;
  return 8;
}

/* Highest single die, or the best identical-dice sum when `helm` is set. */
function diceValue(vals, n, helm) {
  if (n === 0) return 0;
  let max = vals[0];
  for (let i = 1; i < n; i++) if (vals[i] > max) max = vals[i];
  if (!helm) return max;
  let best = max;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = 0; j < n; j++) if (vals[j] === vals[i]) c++;
    const s = c * vals[i];
    if (s > best) best = s;
  }
  return best;
}

function diceMax(vals, n) {
  let max = vals[0];
  for (let i = 1; i < n; i++) if (vals[i] > max) max = vals[i];
  return max;
}

/* -------------------------------------------------------- expectations ---- */
/* Pure functions of a ROW SHAPE, never of battle state, so they are cacheable
   (04). The engine itself memoises nothing (03 ruling 7). */

var _memo = new Map();
var MEMO_ON = true;
var memoHit = 0, memoMiss = 0;

function memoGet(key, compute) {
  if (!MEMO_ON) { memoMiss++; return compute(); }
  const hit = _memo.get(key);
  if (hit !== undefined) { memoHit++; return hit; }
  memoMiss++;
  const v = compute();
  _memo.set(key, v);
  return v;
}

function memoReset() { _memo = new Map(); memoHit = 0; memoMiss = 0; }

/* Enumerate every n-tuple of faces of `type`. n <= 5, so at most 7776 rows. */
function forEachRow(type, n, fn) {
  const f = FACES[type];
  const idx = new Int32Array(n);
  const buf = new Int32Array(n);
  for (;;) {
    for (let i = 0; i < n; i++) buf[i] = f[idx[i]];
    fn(buf, n);
    let i = n - 1;
    while (i >= 0) { idx[i]++; if (idx[i] < 6) break; idx[i] = 0; i--; }
    if (i < 0) break;
  }
}

/* E[value of a fresh row of n dice]. */
function expValue(type, n, helm) {
  if (n === 0) return 0;
  return memoGet('v' + type + ':' + n + ':' + (helm ? 1 : 0), function () {
    let sum = 0, c = 0;
    forEachRow(type, n, function (v, k) { sum += diceValue(v, k, helm); c++; });
    return sum / c;
  });
}

/* Archer, backward induction: E under optimal play with `remaining` dice left
   (the current one included). GAME_RULES 6.3: 3.500 / 4.250 / 4.667 / 4.944
   / 5.130 for a d6. */
function archerEV(type, remaining) {
  return memoGet('a' + type + ':' + remaining, function () {
    const f = FACES[type];
    let s = 0;
    if (remaining <= 1) {
      for (let i = 0; i < 6; i++) s += f[i];
      return s / 6;
    }
    const prev = archerEV(type, remaining - 1);
    for (let i = 0; i < 6; i++) s += (f[i] > prev ? f[i] : prev);
    return s / 6;
  });
}

/* Keep the die he is looking at? He must keep the last die of his row. */
function archerKeeps(type, remaining, v) {
  if (remaining <= 1) return true;
  return v >= archerEV(type, remaining - 1);
}

/* E[hero's final value | these kept dice, `r` still to roll]. Used for the
   wizard's gain, which 6.4 measures on the hero's value, not on the die. */
function expFinal(type, kept, kn, r, helm) {
  let key = 'f' + type + ':' + r + ':' + (helm ? 1 : 0) + ':';
  for (let i = 0; i < kn; i++) key += kept[i] + ',';
  return memoGet(key, function () {
    if (r === 0) return diceValue(kept, kn, helm);
    const buf = new Int32Array(kn + r);
    for (let i = 0; i < kn; i++) buf[i] = kept[i];
    let sum = 0, c = 0;
    forEachRow(type, r, function (v, k) {
      for (let i = 0; i < k; i++) buf[kn + i] = v[i];
      sum += diceValue(buf, kn + r, helm);
      c++;
    });
    return sum / c;
  });
}

/* E[best flip gain available from a whole fresh row of n dice]. This is the
   "best gain still available this round" the wizard's threshold is measured
   against (6.4). */
function gainRow(type, n, helm) {
  if (n === 0) return 0;
  return memoGet('g' + type + ':' + n + ':' + (helm ? 1 : 0), function () {
    let sum = 0, c = 0;
    const buf = new Int32Array(n);
    forEachRow(type, n, function (v, k) {
      for (let i = 0; i < k; i++) buf[i] = v[i];
      const base = diceValue(buf, k, helm);
      let best = 0;
      for (let i = 0; i < k; i++) {
        const o = buf[i];
        buf[i] = opposite(type, o);
        const g = diceValue(buf, k, helm) - base;
        buf[i] = o;
        if (g > best) best = g;
      }
      sum += best;
      c++;
    });
    return sum / c;
  });
}

/* -------------------------------------------------------------- domain ---- */

var HERO_BOARDS = {
  warrior: { dieCounts: [2, 3, 4], oneAtATime: false, mayFlip: false, helmEffective: true },
  archer:  { dieCounts: [3, 4, 5], oneAtATime: true,  mayFlip: false, helmEffective: false },
  dwarf:   { dieCounts: [1, 2, 3], oneAtATime: false, mayFlip: false, helmEffective: true },
  wizard:  { dieCounts: [1, 1, 1], oneAtATime: false, mayFlip: true,  helmEffective: false }
};

function band(wp) { return wp >= 14 ? 2 : wp >= 7 ? 1 : 0; }

var CREATURES = {
  gor:     { name: 'Gor',     str: 2,  health: { unit: 'willpower', current: 4  }, dice: { die: 0, counts: [2, 3, 3] } },
  skral:   { name: 'Skral',   str: 6,  health: { unit: 'willpower', current: 6  }, dice: { die: 0, counts: [2, 3, 3] } },
  wardrak: { name: 'Wardrak', str: 10, health: { unit: 'willpower', current: 7  }, dice: { die: 1, counts: [1, 2, 2] } },
  troll:   { name: 'Troll',   str: 14, health: { unit: 'willpower', current: 12 }, dice: { die: 0, counts: [2, 3, 3] } },
  dragon:  { name: 'Dragon',  str: 20, health: { unit: 'lives',     current: 5  }, dice: { die: 1, counts: [3, 3, 3] } },
  /* Not a rulebook creature. Four base heroes crush a troll in a single round,
     which measures nothing — the ticket's own estimate is ~10 rounds a fight.
     This is a legend-card strength tuned so the two battle values sit within a
     point or two of each other, which is what makes a fight long. */
  contested: { name: 'Legend-card creature', str: 28,
               health: { unit: 'willpower', current: 20 }, dice: { die: 0, counts: [2, 3, 3] } },
  /* The ceiling: strong enough that the heroes gain barely a point a round
     against 20 willpower, so the fight runs to SAFETY_ROUND_LIMIT and ends
     `aborted`. That is the worst case the round limit exists for, and the
     only workload that reaches ~20 rounds a fight. */
  stalemate: { name: 'Stalemate', str: 32,
               health: { unit: 'willpower', current: 20 }, dice: { die: 0, counts: [2, 3, 3] } }
};

/* Five cards x three sections. Representative effect SHAPES only — see the
   header. `blockable` is an explicit boolean on the section (13). */
var CARDS = [
  { win: { kind: 'wpGain',  amount: 3, blockable: false },
    draw: null,
    lose: { kind: 'wpLoss',  amount: 1, blockable: true } },
  { win: { kind: 'wpLoss',  amount: 2, blockable: true },
    draw: null,
    lose: { kind: 'strLoss', amount: 1, blockable: true } },
  { win: { kind: 'refill',  amount: 0, blockable: false },
    draw: null,
    lose: { kind: 'wpLossOne', amount: 3, blockable: true } },
  { win: null, draw: null, lose: null },
  { win: { kind: 'wpLoss',  amount: 2, blockable: true },
    draw: { kind: 'wpLoss',  amount: 1, blockable: true },
    lose: { kind: 'wpLoss',  amount: 3, blockable: true } }
];

/* ------------------------------------------------------ decision points ---- */

var DP_RETREAT = 1, DP_OVERTIME = 2, DP_RUNESTONE = 3, DP_ARCHER = 4,
    DP_WIZARD = 5, DP_BREW = 6, DP_HERB = 7, DP_SHIELD = 8, DP_CARD = 9;

var DP_NAMES = {
  1: 'DP-RETREAT', 2: 'DP-OVERTIME', 3: 'DP-RUNESTONE', 4: 'DP-ARCHER-STOP',
  5: 'DP-WIZARD-FLIP', 6: 'DP-BREW', 7: 'DP-HERB', 8: 'DP-SHIELD', 9: 'DP-CARD'
};

/* A yield is one integer. No payload object is ever allocated. */
function dpOf(code) { return (code / 100) | 0; }
function dpHero(code) { return code % 100; }

/* --------------------------------------------------------------- state ---- */

function makeHero(kind, spec) {
  return {
    kind: kind,
    board: HERO_BOARDS[kind],
    participating: true,
    wp: spec.wp,
    str: spec.str,
    wpModifier: 0,
    strModifier: 0,
    hours: spec.hours,
    overtime: spec.overtime,
    retreatThreshold: spec.retreat,
    helm: !!spec.helm,
    rune: !!spec.rune,
    brew: spec.brew | 0,
    shieldUses: spec.shield | 0,
    herbs: new Int32Array([spec.herb | 0, 0, 0]),
    /* per-round scratch, preallocated so no round allocates */
    dice: new Int32Array(5),
    diceN: 0,
    dieType: 0,
    helmNow: false,
    roundValue: 0,
    herbBonus: 0,
    archerRemaining: 0,
    flipRemaining: 0,
    rolled: false,
    knocked: false,
    left: false,
    /* accounting, for the statistics */
    startStr: spec.str
  };
}

function makeState(cfg, seed) {
  const heroes = [];
  for (let i = 0; i < cfg.heroes.length; i++) {
    heroes.push(makeHero(cfg.heroes[i].kind, cfg.heroes[i]));
  }
  const c = CREATURES[cfg.creature];
  const rng = rngNew(seed);
  const st = {
    rng: rng,
    round: 0,
    outcome: null,
    heroes: heroes,
    allyBonus: cfg.allyBonus | 0,
    creature: {
      name: c.name,
      str: c.str,
      unit: c.health.unit,
      wp: c.health.current,
      lives: c.health.current,
      dice: c.dice,
      stack: null,
      dieVals: new Int32Array(4)
    },
    policy: {
      itemsPolicy: cfg.itemsPolicy || 'auto',
      shieldThreshold: cfg.shieldThreshold === undefined ? 5 : cfg.shieldThreshold,
      brewThreshold: cfg.brewThreshold === undefined ? 3 : cfg.brewThreshold,
      strengthThreshold: 1
    },
    /* scratch reused across rounds */
    alloc: new Int32Array(4),
    log: null,
    snaps: null,
    /* counters the spike reports */
    yields: 0,
    rounds: 0
  };
  if (st.creature.unit === 'lives') {
    /* shuffled distinct card order, drawn at battle start and stored (03) */
    const s = [0, 1, 2, 3, 4];
    for (let i = 4; i > 0; i--) {
      const j = (rngNext(rng) * (i + 1)) | 0;
      const t = s[i]; s[i] = s[j]; s[j] = t;
    }
    st.creature.stack = s;
    st.creature.lives = s.length;
  }
  return st;
}

/* Deep copy of the whole battle state, PRNG included — 03 ruling 1's
   round-boundary snapshot. Measured, because 03 ruling 4 keeps every one. */
function snapshot(st) {
  const hs = new Array(st.heroes.length);
  for (let i = 0; i < st.heroes.length; i++) {
    const h = st.heroes[i];
    hs[i] = {
      kind: h.kind, participating: h.participating, wp: h.wp, str: h.str,
      wpModifier: h.wpModifier, strModifier: h.strModifier,
      hours: h.hours, overtime: h.overtime, retreatThreshold: h.retreatThreshold,
      helm: h.helm, rune: h.rune, brew: h.brew, shieldUses: h.shieldUses,
      herbs: [h.herbs[0], h.herbs[1], h.herbs[2]],
      knocked: h.knocked, left: h.left
    };
  }
  const c = st.creature;
  return {
    prngState: st.rng.s,
    round: st.round,
    heroes: hs,
    creature: {
      str: c.str, unit: c.unit, wp: c.wp, lives: c.lives,
      stack: c.stack ? c.stack.slice() : null
    }
  };
}

/* -------------------------------------------------------------- engine ---- */
/* One synchronous generator. It suspends by yielding an integer and resumes
   with the answer. Who answers is the driver's business (03 ruling 2). */

var SAFETY_ROUND_LIMIT = 20;

function dieCountFor(h) {
  return h.board.dieCounts[band(h.wp + h.wpModifier)];
}

function creatureDieCount(c) {
  const b = band(c.unit === 'lives' ? 20 : c.wp);
  return c.dice.counts[b];
}

function anyParticipating(st) {
  for (let i = 0; i < st.heroes.length; i++) if (st.heroes[i].participating) return true;
  return false;
}

function knockOut(h) {
  h.knocked = true;
  h.participating = false;
  h.str = h.str > 1 ? h.str - 1 : 1;   /* strength floors at 1 (4) */
  h.wp = 3;
}

function* fightGen(st, cfg) {
  const H = st.heroes;
  const C = st.creature;
  const logOn = cfg.log;

  for (let round = 1; round <= SAFETY_ROUND_LIMIT; round++) {
    st.round = round;
    st.rounds++;
    if (cfg.snapshots) st.snaps.push(snapshot(st));

    /* -- 1.1 step 1: leave decisions, before anything is rolled ---------- */
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      if (!h.participating) continue;
      const leave = yield DP_RETREAT * 100 + i;
      if (logOn) st.log.push({ round: round, dp: DP_RETREAT, hero: i, answer: leave });
      if (leave) { h.participating = false; h.left = true; }
    }

    /* -- step 2: pay the hour, and the overtime hour where one is due ---- */
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      if (!h.participating) continue;
      if (h.hours > 0) {
        h.hours--;
      } else if (h.overtime > 0) {
        const take = yield DP_OVERTIME * 100 + i;
        if (logOn) st.log.push({ round: round, dp: DP_OVERTIME, hero: i, answer: take });
        /* overtime may never take a hero to 0 (3) */
        if (take && h.wp - 2 > 0) { h.overtime--; h.wp -= 2; }
        else { h.participating = false; h.left = true; }
      } else {
        h.participating = false; h.left = true;
      }
    }
    if (!anyParticipating(st)) { st.outcome = 'withdrawal'; return; }

    /* -- step 3: each participating hero resolves his own roll ---------- */
    let wizardFlipUsed = false;
    let wizardPresent = false;
    for (let i = 0; i < H.length; i++) {
      if (H[i].participating && H[i].board.mayFlip) wizardPresent = true;
    }

    /* clear last round's roll for EVERY hero before anyone rolls, so the
       auto-policy's projection cannot read a stale value for a hero whose
       turn has not come yet */
    for (let i = 0; i < H.length; i++) {
      H[i].rolled = false; H[i].herbBonus = 0; H[i].diceN = 0; H[i].roundValue = 0;
    }

    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      if (!h.participating) continue;

      /* rune stones: chosen fresh every round, before he rolls (7) */
      let useBlack = false;
      if (h.rune) {
        useBlack = yield DP_RUNESTONE * 100 + i;
        if (logOn) st.log.push({ round: round, dp: DP_RUNESTONE, hero: i, answer: useBlack });
      }

      const type = useBlack ? 1 : 0;
      const n = useBlack ? 1 : dieCountFor(h);
      const helm = h.helm && !useBlack && h.board.helmEffective;
      h.dieType = type;
      h.helmNow = helm;

      if (h.board.oneAtATime && !useBlack) {
        /* archer: one at a time, only the last die counts (6.3) */
        let d = 0;
        for (; d < n; d++) {
          h.dice[0] = rollDie(st.rng, type);
          h.diceN = 1;
          h.archerRemaining = n - d;
          if (d === n - 1) break;
          const stop = yield DP_ARCHER * 100 + i;
          if (logOn) st.log.push({ round: round, dp: DP_ARCHER, hero: i, answer: stop });
          if (stop) break;
        }
        /* the wizard is offered a flip on the die the archer kept (6.4) */
        if (wizardPresent && !wizardFlipUsed) {
          h.flipRemaining = 0;
          const idx = yield DP_WIZARD * 100 + i;
          if (logOn) st.log.push({ round: round, dp: DP_WIZARD, hero: i, answer: idx });
          if (idx >= 0) { h.dice[idx] = opposite(type, h.dice[idx]); wizardFlipUsed = true; }
        }
      } else {
        for (let d = 0; d < n; d++) {
          h.dice[h.diceN++] = rollDie(st.rng, type);
          /* 01's finding: the flip is offered after EVERY die */
          if (wizardPresent && !wizardFlipUsed) {
            h.flipRemaining = n - 1 - d;
            const idx = yield DP_WIZARD * 100 + i;
            if (logOn) st.log.push({ round: round, dp: DP_WIZARD, hero: i, answer: idx });
            if (idx >= 0) { h.dice[idx] = opposite(type, h.dice[idx]); wizardFlipUsed = true; }
          }
        }
      }

      h.rolled = true;
      let base = diceValue(h.dice, h.diceN, helm);
      /* published before the item decisions, because the auto-policy's
         projection reads it for heroes who have already rolled */
      h.roundValue = base;

      /* helm OR brew, never both (7) */
      if (h.brew > 0) {
        const drink = yield DP_BREW * 100 + i;
        if (logOn) st.log.push({ round: round, dp: DP_BREW, hero: i, answer: drink });
        if (drink) { h.brew--; base = 2 * diceMax(h.dice, h.diceN); h.roundValue = base; }
      }

      /* the herb adds to STRENGTH, after the brew has doubled the die (7) */
      if (h.herbs[0] || h.herbs[1] || h.herbs[2]) {
        const t = yield DP_HERB * 100 + i;
        if (logOn) st.log.push({ round: round, dp: DP_HERB, hero: i, answer: t });
        if (t >= 0) { h.herbBonus = h.herbs[t]; h.herbs[t] = 0; }
      }

      h.roundValue = base;
    }

    /* -- steps 4 and 5: the two battle values --------------------------- */
    let group = st.allyBonus;
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      if (!h.participating) continue;
      group += h.str + h.strModifier + h.roundValue + h.herbBonus;
    }

    const cn = creatureDieCount(C);
    for (let j = 0; j < cn; j++) C.dieVals[j] = rollDie(st.rng, C.dice.die);
    /* creatures always add identical dice (9) */
    const creatureValue = C.str + diceValue(C.dieVals, cn, true);

    const diff = group - creatureValue;

    if (C.unit === 'lives') {
      /* -- 1 [correction]: no willpower is applied on either side in a
            dragon fight; the sign of the difference selects a card section -- */
      const card = CARDS[C.stack[0]];
      const section = diff > 0 ? card.win : diff < 0 ? card.lose : card.draw;
      if (section) {
        const ans = yield DP_CARD * 100 + C.stack[0];
        if (logOn) st.log.push({ round: round, dp: DP_CARD, card: C.stack[0], answer: ans });
        applyCardEffect(st, section, ans);
      }
      if (diff > 0) {
        C.stack.shift();                 /* the removed card IS the dragon's life */
        C.lives = C.stack.length;
        if (C.lives === 0) { st.outcome = 'creature-defeated'; return; }
      } else {
        C.stack.push(C.stack.shift());   /* draw or loss: to the bottom */
      }
    } else if (diff > 0) {
      C.wp -= diff;
      if (C.wp <= 0) { st.outcome = 'creature-defeated'; return; }
    } else if (diff < 0) {
      const loss = -diff;
      /* -- step 6: the shield, raised once the loss can be SEEN (7.1) ---- */
      for (let i = 0; i < H.length; i++) {
        const h = H[i];
        if (!h.participating) continue;
        let shielded = false;
        if (h.shieldUses > 0) {
          shielded = yield DP_SHIELD * 100 + i;
          if (logOn) st.log.push({ round: round, dp: DP_SHIELD, hero: i, answer: shielded });
        }
        if (shielded) { h.shieldUses--; continue; }
        h.wp -= loss;
      }
    }

    /* -- step 8: knock-outs (4) ----------------------------------------- */
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      if (h.participating && h.wp <= 0) knockOut(h);
    }
    /* the temporary modifier is cleared at the CLOSE of the round (13) */
    for (let i = 0; i < H.length; i++) { H[i].wpModifier = 0; H[i].strModifier = 0; }

    if (!anyParticipating(st)) {
      let allKnocked = true;
      for (let i = 0; i < H.length; i++) if (!H[i].knocked) allKnocked = false;
      st.outcome = allKnocked ? 'heroes-defeated' : 'withdrawal';
      return;
    }
  }
  st.outcome = 'aborted';
}

/* A group-wide change is freely splittable, applied as far as the group can
   absorb it, remainder discarded (13). */
function applyCardEffect(st, section, ans) {
  const H = st.heroes;
  if (ans && ans.shieldHero >= 0) {
    H[ans.shieldHero].shieldUses--;
    return;                                /* one charge, the whole effect gone */
  }
  const a = ans ? ans.allocation : null;
  switch (section.kind) {
    case 'wpLoss':
      for (let i = 0; i < H.length; i++) {
        const h = H[i];
        if (!h.participating) continue;
        const take = a ? a[i] : section.amount;
        if (take > 0) {
          h.wp -= take;
          if (h.wp <= 0) knockOut(h);      /* a card CAN knock a hero out (13) */
        }
      }
      break;
    case 'wpLossOne': {
      const i = ans && ans.target >= 0 ? ans.target : firstParticipating(st);
      if (i >= 0) {
        H[i].wp -= section.amount;
        if (H[i].wp <= 0) knockOut(H[i]);
      }
      break;
    }
    case 'strLoss': {
      const i = ans && ans.target >= 0 ? ans.target : firstParticipating(st);
      if (i >= 0) H[i].str = H[i].str > 1 ? H[i].str - 1 : 1;
      break;
    }
    case 'wpGain':
      for (let i = 0; i < H.length; i++) {
        const h = H[i];
        if (h.participating) h.wp = Math.min(20, h.wp + section.amount);
      }
      break;
    case 'refill':
      for (let i = 0; i < H.length; i++) if (H[i].participating) H[i].brew = 2;
      break;
  }
}

function firstParticipating(st) {
  for (let i = 0; i < st.heroes.length; i++) if (st.heroes[i].participating) return i;
  return -1;
}

/* --------------------------------------------------------- auto-policy ---- */
/* Lives entirely outside the engine; the engine never imports it (03). */

/* Projected group value against the creature's exact expectation (04):
   resolved die values for heroes who have rolled, E[die value] for the rest. */
function projection(st) {
  const H = st.heroes;
  let group = st.allyBonus;
  for (let i = 0; i < H.length; i++) {
    const h = H[i];
    if (!h.participating) continue;
    group += h.str + h.strModifier + h.herbBonus;
    if (h.rolled) {
      group += h.roundValue;
    } else {
      const helm = h.helm && h.board.helmEffective;
      group += expValue(0, dieCountFor(h), helm);
    }
  }
  const C = st.creature;
  const cn = creatureDieCount(C);
  const creature = C.str + expValue(C.dice.die, cn, true);
  return group - creature;
}

var _cardAnswer = { shieldHero: -1, option: 0, target: -1, allocation: new Int32Array(4) };

function autoAnswer(st, code) {
  const kind = dpOf(code);
  const i = dpHero(code);
  const H = st.heroes;
  const h = H[i];

  switch (kind) {
    case DP_RETREAT: {
      /* look THROUGH the overtime cost the round is about to charge (2) */
      let wp = h.wp + h.wpModifier;
      if (h.hours === 0 && h.overtime > 0) wp -= 2;
      return wp <= h.retreatThreshold;
    }

    case DP_OVERTIME:
      return true;                    /* taken whenever legal (3) */

    case DP_RUNESTONE: {
      /* degenerate by 04: the black die's 8.667 beats every fieldable row,
         but it is implemented as the comparison, not as a constant */
      const helm = h.helm && h.board.helmEffective;
      const own = h.board.oneAtATime
        ? archerEV(0, dieCountFor(h))
        : expValue(0, dieCountFor(h), helm);
      return expValue(1, 1, false) >= own;
    }

    case DP_ARCHER:
      return archerKeeps(h.dieType, h.archerRemaining, h.dice[0]);

    case DP_WIZARD: {
      const r = h.flipRemaining;
      const helm = h.helmNow;
      const type = h.dieType;

      /* the gain of flipping each kept die, measured on the HERO's final
         value over his dice still to roll (6.4) */
      const before = expFinal(type, h.dice, h.diceN, r, helm);
      let bestIdx = -1, bestGain = 0;
      for (let d = 0; d < h.diceN; d++) {
        const o = h.dice[d];
        h.dice[d] = opposite(type, o);
        const after = expFinal(type, h.dice, h.diceN, r, helm);
        h.dice[d] = o;
        const g = after - before;
        if (g > bestGain) { bestGain = g; bestIdx = d; }
      }
      if (bestIdx < 0) return -1;

      /* the best gain still available: the rest of this hero's dice first,
         then each LATER hero's whole roll */
      let bestRemaining = r > 0 ? gainRow(type, r, helm) : 0;
      for (let j = i + 1; j < H.length; j++) {
        const o = H[j];
        if (!o.participating) continue;
        const oHelm = o.helm && o.board.helmEffective;
        const g = gainRow(0, dieCountFor(o), oHelm);
        if (g > bestRemaining) bestRemaining = g;
      }
      return bestGain >= bestRemaining ? bestIdx : -1;
    }

    case DP_BREW: {
      if (st.policy.itemsPolicy === 'never') return false;
      const helmValue = diceValue(h.dice, h.diceN, h.helmNow);
      const brewValue = 2 * diceMax(h.dice, h.diceN);
      const gain = brewValue - helmValue;
      if (gain <= 0) return false;
      if (st.policy.itemsPolicy === 'always') return true;
      if (gain < st.policy.brewThreshold) return false;
      /* spend only what closes the gap; the target is >=, a draw costs
         nothing (04) */
      const shortfall = -projection(st);
      if (shortfall <= 0) return false;
      return true;
    }

    case DP_HERB: {
      if (st.policy.itemsPolicy === 'never') return -1;
      const shortfall = -projection(st);
      if (st.policy.itemsPolicy !== 'always' && shortfall <= 0) return -1;
      /* no threshold: spend the SMALLEST sufficient token (04) */
      let bestT = -1, bestB = 99;
      for (let t = 0; t < 3; t++) {
        const b = h.herbs[t];
        if (b > 0 && b >= shortfall && b < bestB) { bestB = b; bestT = t; }
      }
      if (bestT >= 0) return bestT;
      for (let t = 0; t < 3; t++) if (h.herbs[t] > 0) return t;
      return -1;
    }

    case DP_SHIELD: {
      /* reactive, against EFFECTIVE willpower (04 adopting 7-Simulator) */
      const wp = h.wp + h.wpModifier;
      return wp <= st.policy.shieldThreshold;
    }

    case DP_CARD: {
      const a = _cardAnswer;
      a.shieldHero = -1; a.option = 0; a.target = -1;
      let total = 0;
      for (let j = 0; j < H.length; j++) {
        a.allocation[j] = 0;
        if (H[j].participating) total += H[j].wp + H[j].wpModifier;
      }
      /* two thresholds, either sufficient: group TOTAL willpower below the
         shield threshold, or a strength cost at all (16) */
      if (total <= st.policy.shieldThreshold) {
        for (let j = 0; j < H.length; j++) {
          if (H[j].participating && H[j].shieldUses > 0) { a.shieldHero = j; break; }
        }
      }
      a.target = firstParticipating(st);
      return a;
    }
  }
  return false;
}

/* -------------------------------------------------------------- drivers ---- */

/* Variant "step": the literal 03 ruling 2 contract — step() returns a fresh
   {done}|{ready}|{awaiting} union object on every call. */
function runFightStep(st, cfg) {
  const g = fightGen(st, cfg);
  let sent;
  for (;;) {
    const r = g.next(sent);
    const frame = r.done ? { done: st.outcome } : { awaiting: r.value };
    if (frame.done !== undefined) return st.outcome;
    st.yields++;
    sent = autoAnswer(st, frame.awaiting);
  }
}

/* Variant "tight": the same generator, driven without the union wrapper.
   Nothing is allocated per yield except gen.next()'s own result object. */
function runFightTight(st, cfg) {
  const g = fightGen(st, cfg);
  let r = g.next();
  while (!r.done) {
    st.yields++;
    r = g.next(autoAnswer(st, r.value));
  }
  return st.outcome;
}

/* --------------------------------------------------------------- stats ---- */
/* Welford for the mean, Wilson at 95% for every proportion (06). */

function newAcc(nHeroes) {
  const per = [];
  for (let i = 0; i < nHeroes; i++) {
    per.push({ knocked: 0, wpN: 0, wpMean: 0, wpM2: 0, strLoss: 0 });
  }
  return {
    fights: 0,
    win: 0, defeated: 0, withdrawal: 0, aborted: 0,
    roundsHist: new Int32Array(21),
    roundsN: 0, roundsMean: 0, roundsM2: 0,
    heroes: per
  };
}

function welford(o, nKey, meanKey, m2Key, x) {
  o[nKey]++;
  const d = x - o[meanKey];
  o[meanKey] += d / o[nKey];
  o[m2Key] += d * (x - o[meanKey]);
}

function accumulate(acc, st) {
  acc.fights++;
  if (st.outcome === 'creature-defeated') acc.win++;
  else if (st.outcome === 'heroes-defeated') acc.defeated++;
  else if (st.outcome === 'withdrawal') acc.withdrawal++;
  else acc.aborted++;
  const b = st.rounds > 20 ? 20 : st.rounds;
  acc.roundsHist[b]++;
  welford(acc, 'roundsN', 'roundsMean', 'roundsM2', st.rounds);
  for (let i = 0; i < st.heroes.length; i++) {
    const h = st.heroes[i], p = acc.heroes[i];
    if (h.knocked) p.knocked++;
    else welford(p, 'wpN', 'wpMean', 'wpM2', h.wp);
    p.strLoss += h.startStr - h.str;
  }
}

/* Wilson score interval at 95%. */
function wilson(k, n) {
  if (n === 0) return { p: 0, lo: 0, hi: 0 };
  const z = 1.959964;
  const p = k / n;
  const d = 1 + z * z / n;
  const c = p + z * z / (2 * n);
  const s = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return { p: p, lo: Math.max(0, (c - s) / d), hi: Math.min(1, (c + s) / d) };
}

/* ----------------------------------------------------------------- run ---- */

function deriveFightSeed(runSeed, i) {
  /* the worker derives each fight's seed by index (05) */
  let x = (runSeed ^ Math.imul(i + 1, 0x9E3779B1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85EBCA6B) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xC2B2AE35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

/* Runs `count` fights and returns the accumulator plus the counters.
   `from`/`to` let the caller slice the run so the page stays responsive. */
function runSlice(cfg, runSeed, from, to, acc, counters) {
  const driver = cfg.driver === 'step' ? runFightStep : runFightTight;
  for (let i = from; i < to; i++) {
    const st = makeState(cfg, deriveFightSeed(runSeed, i));
    if (cfg.log) st.log = [];
    if (cfg.snapshots) st.snaps = [];
    driver(st, cfg);
    accumulate(acc, st);
    counters.yields += st.yields;
    counters.rounds += st.rounds;
    if (cfg.log) counters.logEntries += st.log.length;
  }
}

/* ------------------------------------------------- suspension micro-bench -- */
/* Isolates the cost of the suspension mechanism itself, so the fused-fast-path
   question can be answered without writing the rules a second time. Same
   payload shape as the engine: one integer out, one answer back. */

function* microGen(n) {
  let acc = 0;
  for (let i = 0; i < n; i++) acc += yield (i % 900) + 100;
  return acc;
}

function microYieldTight(n) {
  const g = microGen(n);
  let r = g.next();
  while (!r.done) r = g.next(r.value & 7);
  return r.value;
}

function microYieldStep(n) {
  const g = microGen(n);
  let sent, out = 0;
  for (;;) {
    const r = g.next(sent);
    const frame = r.done ? { done: r.value } : { awaiting: r.value };
    if (frame.done !== undefined) return frame.done;
    sent = frame.awaiting & 7;
    out += sent;
  }
}

function microDirect(n) {
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const dp = (i % 900) + 100;
    acc += dp & 7;
  }
  return acc;
}

/* ------------------------------------------------------------- presets ---- */

var HERO_SPECS = {
  warrior: { kind: 'warrior', wp: 7, str: 5, hours: 7, overtime: 3, retreat: 0,
             helm: true, rune: false, brew: 2, shield: 2, herb: 0 },
  archer:  { kind: 'archer',  wp: 7, str: 4, hours: 7, overtime: 3, retreat: 0,
             helm: false, rune: true, brew: 0, shield: 0, herb: 4 },
  dwarf:   { kind: 'dwarf',   wp: 7, str: 5, hours: 7, overtime: 3, retreat: 0,
             helm: true, rune: false, brew: 0, shield: 2, herb: 3 },
  wizard:  { kind: 'wizard',  wp: 7, str: 3, hours: 7, overtime: 3, retreat: 0,
             helm: false, rune: false, brew: 2, shield: 0, herb: 4 }
};

var PRESETS = {
  contested: {
    label: '4 heroes vs a contested creature',
    heroes: [HERO_SPECS.warrior, HERO_SPECS.archer, HERO_SPECS.dwarf, HERO_SPECS.wizard],
    creature: 'contested', allyBonus: 0
  },
  troll4: {
    label: '4 heroes vs troll',
    heroes: [HERO_SPECS.warrior, HERO_SPECS.archer, HERO_SPECS.dwarf, HERO_SPECS.wizard],
    creature: 'troll', allyBonus: 0
  },
  gor2: {
    label: '2 heroes vs gor',
    heroes: [HERO_SPECS.warrior, HERO_SPECS.dwarf],
    creature: 'gor', allyBonus: 0
  },
  dragon4: {
    label: '4 heroes vs dragon',
    heroes: [HERO_SPECS.warrior, HERO_SPECS.archer, HERO_SPECS.dwarf, HERO_SPECS.wizard],
    creature: 'dragon', allyBonus: 0
  },
  /* Hours are raised past the rulebook's 7 on purpose: they are user-editable
     and `validate` only warns, so this configuration is reachable in the app,
     and without it the fight ends in withdrawal at round 10 before the round
     limit is ever approached. */
  stalemate: {
    label: '4 heroes, stalemate (hits the round limit)',
    heroes: [
      { ...HERO_SPECS.warrior, hours: 25 }, { ...HERO_SPECS.archer, hours: 25 },
      { ...HERO_SPECS.dwarf, hours: 25 }, { ...HERO_SPECS.wizard, hours: 25 }
    ],
    creature: 'stalemate', allyBonus: 0
  }
};

function cfgFor(presetKey, opts) {
  const p = PRESETS[presetKey];
  return {
    label: p.label,
    heroes: p.heroes,
    creature: p.creature,
    allyBonus: p.allyBonus,
    itemsPolicy: 'auto',
    driver: (opts && opts.driver) || 'step',
    log: !!(opts && opts.log),
    snapshots: !!(opts && opts.snapshots)
  };
}

/* --------------------------------------------------------------- export --- */

var Spike = {
  PRESETS: PRESETS,
  cfgFor: cfgFor,
  makeState: makeState,
  runSlice: runSlice,
  newAcc: newAcc,
  wilson: wilson,
  memoReset: memoReset,
  memoStats: function () { return { hit: memoHit, miss: memoMiss, size: _memo.size }; },
  setMemo: function (on) { MEMO_ON = on; },
  runFightTight: runFightTight,
  runFightStep: runFightStep,
  deriveFightSeed: deriveFightSeed,
  micro: { yieldTight: microYieldTight, yieldStep: microYieldStep, direct: microDirect },
  DP_NAMES: DP_NAMES,
  CREATURES: CREATURES,
  expValue: expValue,
  archerEV: archerEV
};

if (typeof module !== 'undefined' && module.exports) module.exports = Spike;
if (typeof window !== 'undefined') window.Spike = Spike;
