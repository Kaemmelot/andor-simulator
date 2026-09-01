#!/usr/bin/env bash
# Tight loop for the one open harness item: does `?run=N` ever reach `data-run-complete`?
#
# render.sh answers that too, but only after sixteen combos and forty-odd chromium launches. This
# runs the *single* rail combo, through the same page, with the same flags, and prints whatever the
# harness emitted — `contrast-error` (with its progress/button/app-ready detail) or the first bytes
# of `contrast-result`. One chromium invocation, seconds not minutes.
#
# Claude cannot run this (strictly-confined snap: no node, chromium or python on its PATH):
#   ! bash scripts/rail-probe.sh                                    # build, then probe run=2000
#   ! SKIP_BUILD=1 FIGHTS='64 512' HOLD='4000 12000' bash scripts/rail-probe.sh
#
# FIGHTS and HOLD are space-separated lists and are swept as a grid. HOLD is the real milliseconds
# the harness page buys the worker by holding a request open (see contrast-harness.html); it is
# spent in real time and costs the virtual-time budget nothing.
set -u
cd "$(dirname "$0")/.." || exit 1

PORT=8936
FIGHTS=${FIGHTS:-2000}
HOLD=${HOLD:-4000}
OUT=scripts/shots
mkdir -p "$OUT"

if [ -z "${SKIP_BUILD:-}" ]; then
  echo "== build =="
  pnpm build || { echo ">>> build failed"; exit 1; }
fi
cp scripts/contrast-harness.html dist/contrast-harness.html

PROFILE_DIR="$(mktemp -d)"
CACHE_DIR="$(mktemp -d)"

python3 scripts/serve.py "$PORT" dist >"$OUT/rail-probe-server.log" 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null; rm -rf "$PROFILE_DIR" "$CACHE_DIR"' EXIT

echo "waiting for :$PORT ..."
for ((i = 0; i < 200; i++)); do
  (echo >"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null && break
  sleep 0.1
done
if ! (echo >"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then
  echo ">>> the dist/ server never came up on :$PORT — see $OUT/rail-probe-server.log"
  exit 1
fi

# One probe per (fights, hold) pair. FIGHTS and HOLD may each be a space-separated list, so a
# single invocation can sweep the throughput question: how many fights fit in N real milliseconds?
for fights in $FIGHTS; do
  for hold in $HOLD; do
    url="http://127.0.0.1:$PORT/contrast-harness.html?w=1440&h=1400&theme=parchment&size=16&run=$fights&hold=$hold&storage=memory"
    started=$SECONDS
    chromium --headless=new --disable-gpu --user-data-dir="$PROFILE_DIR" --disk-cache-dir="$CACHE_DIR" \
      --hide-scrollbars --force-device-scale-factor=1 \
      --virtual-time-budget=10000 --window-size=1440,1400 \
      --dump-dom "$url" >"$OUT/rail-probe.html" 2>"$OUT/rail-probe.chromium.log"
    elapsed=$((SECONDS - started))

    printf 'run=%-6s hold=%-6s (%2ds real)  ' "$fights" "$hold" "$elapsed"
    if grep -q '<pre id="contrast-error">' "$OUT/rail-probe.html"; then
      echo
      sed -n '/<pre id="contrast-error">/,/<\/pre>/p' "$OUT/rail-probe.html" | sed -e 's/<[^>]*>//g'
    elif grep -q '<pre id="contrast-result">' "$OUT/rail-probe.html"; then
      echo "OK — the run completed and the rail was measured"
    else
      echo ">>> emitted nothing at all ($(wc -c <"$OUT/rail-probe.html") bytes of DOM)"
    fi
  done
done

echo
echo "== worker chunk requests =="
grep -c 'sim.worker\|worker' "$OUT/rail-probe-server.log" || true
grep '__wait' "$OUT/rail-probe-server.log" || echo "(no /__wait request — the clock was never held)"
