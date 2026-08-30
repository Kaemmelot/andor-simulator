#!/usr/bin/env bash
# THROWAWAY — re-copies the perf spike's engine into this build and swaps its
# CommonJS tail for ESM exports. Run whenever perf-budget/engine.js changes, so
# the measured JS weight is the engine that was actually benchmarked.
#
#   ! bash .scratch/andor-simulator/prototype/bundle-budget/sync-engine.sh
set -eu
cd "$(dirname "$0")"
cp ../perf-budget/engine.js src/engine/engine.js
python3 - <<'PY'
p = 'src/engine/engine.js'
s = open(p).read()
old = ("if (typeof module !== 'undefined' && module.exports) module.exports = Spike;\n"
       "if (typeof window !== 'undefined') window.Spike = Spike;\n")
new = ("export default Spike;\n"
       "export { Spike, runSlice, newAcc, wilson, cfgFor, PRESETS, deriveFightSeed };\n")
if old not in s:
    raise SystemExit('CommonJS tail not found — engine.js changed shape, fix this script')
open(p, 'w').write(s.replace(old, new))
print('synced: src/engine/engine.js')
PY
