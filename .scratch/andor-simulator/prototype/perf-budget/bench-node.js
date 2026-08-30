/* THROWAWAY — the same suite the page runs, headless, for a desktop baseline.
   node bench-node.js [preset] [count]                 */

'use strict';
const S = require('./engine.js');

const preset = process.argv[2] || 'contested';
const count = parseInt(process.argv[3] || '10000', 10);
const SEED = 0x5EED1234;

function fmt(n, d) {
  if (!isFinite(n)) return '-';
  return n.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
}

const rows = [];
const notes = [];

/* Median of `repeats`, because a single timing put the step()-union variant
   16.7% above the baseline while the micro-benchmark said the wrapper costs
   2.4 ns a yield. One of those numbers is noise or ordering, and only a
   repeated measurement can say which. */
function run(name, cfg, n, repeats = 3) {
  let acc, ct;
  const times = [];
  for (let k = 0; k < repeats; k++) {
    acc = S.newAcc(cfg.heroes.length);
    ct = { yields: 0, rounds: 0, logEntries: 0 };
    const t0 = process.hrtime.bigint();
    S.runSlice(cfg, SEED, 0, n, acc, ct);
    times.push(Number(process.hrtime.bigint() - t0) / 1e6);
  }
  times.sort((a, b) => a - b);
  const ms = times[times.length >> 1];
  const r = { name, ms, fights: n, rounds: ct.rounds, yields: ct.yields,
              logEntries: ct.logEntries, acc,
              spread: times.length > 1 ? (times[times.length - 1] - times[0]) / ms : 0 };
  rows.push(r);
  return r;
}

/* warm the JIT and the expectations cache before anything is timed */
run('(warm-up, discarded)', S.cfgFor(preset, {}), 500);
rows.length = 0;

let baseline = null;
for (const n of [1000, 10000, 100000]) {
  if (n > count) continue;
  const r = run(S.PRESETS[preset].label + ' — ' + n.toLocaleString('en-GB') + ' fights',
                S.cfgFor(preset, {}), n);
  if (n === count) baseline = r;
}
for (const k of Object.keys(S.PRESETS)) {
  if (k === preset) continue;
  run(S.PRESETS[k].label + ' — ' + count.toLocaleString('en-GB') + ' fights',
      S.cfgFor(k, {}), count);
}

const rel = (r) => {
  if (!baseline) return;
  const d = 100 * (r.ms - baseline.ms) / baseline.ms;
  r.rel = (d >= 0 ? '+' : '') + fmt(d, 1) + '%';
};

rel(run('tight loop (no union object)', S.cfgFor(preset, { driver: 'tight' }), count));
rel(run('+ round snapshots', S.cfgFor(preset, { snapshots: true }), count));
const logRun = run('+ decision log (autopilot / play)', S.cfgFor(preset, { log: true }), count);
rel(logRun);

/* the baseline again, last, so ordering drift is visible rather than folded
   into every "vs base" figure above */
const baseline2 = run('baseline again (drift check)', S.cfgFor(preset, {}), count);
rel(baseline2);

S.setMemo(false);
const noMemo = run('expectations memo OFF', S.cfgFor(preset, {}), Math.min(count, 2000), 1);
S.setMemo(true);
if (baseline) {
  const ratio = (noMemo.ms / noMemo.fights) / (baseline.ms / baseline.fights);
  noMemo.rel = '×' + fmt(ratio, 1) + ' per fight';
  notes.push('Expectations memo: ×' + fmt(ratio, 1) + ' per fight without it.');
}

/* suspension micro-benchmark */
{
  const N = 3000000;
  S.micro.direct(200000); S.micro.yieldTight(200000); S.micro.yieldStep(200000);
  const t = () => Number(process.hrtime.bigint()) / 1e6;
  let a = t(); S.micro.direct(N); const tDirect = t() - a;
  a = t(); S.micro.yieldTight(N); const tTight = t() - a;
  a = t(); S.micro.yieldStep(N); const tStep = t() - a;
  rows.push({ name: 'micro: direct call, no generator', ms: tDirect, fights: 0, rounds: 0, yields: N });
  rows.push({ name: 'micro: generator, tight next()', ms: tTight, fights: 0, rounds: 0, yields: N });
  rows.push({ name: 'micro: generator + step() union', ms: tStep, fights: 0, rounds: 0, yields: N });
  const perTight = (tTight - tDirect) / N * 1e6;
  const perStep = (tStep - tDirect) / N * 1e6;
  notes.push('One suspension costs ' + fmt(perTight, 1) + ' ns over a direct call, ' +
             fmt(perStep, 1) + ' ns with the step() union object.');
  if (baseline) {
    const totalStep = perStep * baseline.yields / 1e6;
    notes.push('The baseline made ' + fmt(baseline.yields, 0) + ' suspensions: the mechanism is ' +
               fmt(totalStep, 1) + ' ms of ' + fmt(baseline.ms, 0) + ' ms — ' +
               fmt(100 * totalStep / baseline.ms, 1) + '% of the run. That is the ceiling on what a ' +
               'fused fast path could save.');
  }
}

/* play workload */
{
  const RESTARTS = 15;
  const cfg = S.cfgFor(preset, {});
  const each = [];
  for (let k = 0; k < RESTARTS; k++) {
    const acc = S.newAcc(cfg.heroes.length);
    const ct = { yields: 0, rounds: 0, logEntries: 0 };
    const t0 = process.hrtime.bigint();
    S.runSlice(cfg, SEED, 0, count, acc, ct);
    each.push(Number(process.hrtime.bigint() - t0) / 1e6);
  }
  const total = each.reduce((a, b) => a + b, 0);
  rows.push({ name: 'play: ' + RESTARTS + ' restarts × ' + count.toLocaleString('en-GB'),
              ms: total, fights: count * RESTARTS, rounds: 0, yields: 0 });
  notes.push('Play: mean restart ' + fmt(total / RESTARTS, 0) + ' ms, worst ' +
             fmt(Math.max(...each), 0) + ' ms, ' + fmt(total / 1000, 1) + ' s for one round.');
}

/* determinism + the expectations the rules document asserts */
{
  const sig = (drv) => {
    const acc = S.newAcc(S.PRESETS[preset].heroes.length);
    const ct = { yields: 0, rounds: 0, logEntries: 0 };
    S.runSlice(S.cfgFor(preset, { driver: drv }), SEED, 0, 2000, acc, ct);
    return [acc.win, acc.defeated, acc.withdrawal, acc.aborted,
            acc.roundsMean.toFixed(9), ct.rounds, ct.yields].join('|');
  };
  const a = sig('step'), b = sig('step'), c = sig('tight');
  notes.push('Determinism: same seed twice ' + (a === b ? 'identical' : 'DIFFERENT') +
             '; step() vs tight ' + (a === c ? 'identical' : 'DIFFERENT') + ' — ' + a);

  const ev = [S.archerEV(0, 1), S.archerEV(0, 2), S.archerEV(0, 3), S.archerEV(0, 4), S.archerEV(0, 5)];
  /* E[k] = mean over faces of max(f, E[k-1]); E5 is 5.1296296, not the
     5.1299726 an earlier revision of this file mistyped. GAME_RULES.md's
     "5.130" is correct. */
  const want = [3.5, 4.25, 4.6666667, 4.9444444, 5.1296296];
  const ok = ev.every((x, i) => Math.abs(x - want[i]) < 1e-5) &&
             Math.abs(S.expValue(1, 1, false) - 8.6666667) < 1e-5 &&
             Math.abs(S.expValue(1, 2, true) - 12.2222222) < 1e-4 &&
             Math.abs(S.expValue(0, 3, true) - 6.3055556) < 1e-4;
  notes.push('Expectations vs GAME_RULES.md: ' + (ok ? 'all match' : 'MISMATCH') +
             ' — archer ' + ev.map(x => x.toFixed(3)).join('/') +
             ', black ' + S.expValue(1, 1, false).toFixed(3) +
             ', 2 black w/ sums ' + S.expValue(1, 2, true).toFixed(3) +
             ', helm 3×d6 ' + S.expValue(0, 3, true).toFixed(3));
}

if (baseline) {
  const w = S.wilson(baseline.acc.win, baseline.acc.fights);
  notes.push('Sanity: win ' + fmt(100 * w.p, 1) + '% (' + fmt(100 * w.lo, 1) + '–' +
             fmt(100 * w.hi, 1) + '), mean ' + fmt(baseline.acc.roundsMean, 2) + ' rounds, ' +
             fmt(100 * baseline.acc.aborted / baseline.acc.fights, 1) + '% aborted.');
  notes.push(fmt(count, 0) + ' fights: ' + fmt(baseline.ms, 0) + ' ms — ' +
             (baseline.ms <= 400 ? 'inside' : 'over') + ' the 400 ms debounce. 100 000 extrapolates to ' +
             fmt(baseline.ms * (100000 / count) / 1000, 1) + ' s.');
  const m = S.memoStats();
  notes.push('Expectations cache: ' + m.size + ' row shapes, ' + fmt(m.hit, 0) + ' hits / ' +
             fmt(m.miss, 0) + ' misses (' + fmt(100 * m.hit / (m.hit + m.miss), 1) + '%).');
  notes.push('Decision log: ' + fmt(logRun.logEntries / count, 1) + ' entries per fight.');
}

console.log('## Perf spike — node ' + process.version + ' (desktop baseline)');
console.log('');
console.log('preset: ' + S.PRESETS[preset].label + ', count: ' + count);
console.log('');
console.log('| measurement | ms | spread | fights/s | us/fight | rounds | yields | y/round | vs base |');
console.log('| --- | --: | --: | --: | --: | --: | --: | --: | --: |');
for (const r of rows) {
  console.log('| ' + r.name + ' | ' + fmt(r.ms, 1) + ' | ' +
    (r.spread ? fmt(100 * r.spread, 1) + '%' : '-') + ' | ' +
    (r.fights ? fmt(r.fights / (r.ms / 1000), 0) : '-') + ' | ' +
    (r.fights ? fmt(r.ms * 1000 / r.fights, 1) : '-') + ' | ' +
    (r.rounds ? fmt(r.rounds, 0) : '-') + ' | ' +
    (r.yields ? fmt(r.yields, 0) : '-') + ' | ' +
    (r.rounds ? fmt(r.yields / r.rounds, 1) : '-') + ' | ' + (r.rel || '-') + ' |');
}
console.log('');
for (const n of notes) console.log('- ' + n);
