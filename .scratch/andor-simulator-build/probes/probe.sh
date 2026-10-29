#!/usr/bin/env bash
# Runs the throwaway diagnostics (idb-probe.html, worker-probe.html) under the *exact* flags the
# render harness uses. Separate from render.sh because it answers questions about the platform
# rather than about the app, and because it must keep working when the app itself does not.
#
# It waits for the socket to accept rather than sleeping a guessed interval — a hand-rolled
# `sleep 2` gave Chromium its own ERR_CONNECTION_REFUSED page, which dumps a perfectly valid 188 kB
# of DOM and looks for all the world like a result. render.sh learned this the same way.
#
#   bash .scratch/andor-simulator-build/probes/probe.sh
set -u
cd "$(dirname "$0")/../../.." || exit 1

PORT=8935
PROFILE_DIR="$(mktemp -d)"

python3 scripts/serve.py "$PORT" .scratch/andor-simulator-build/probes >/tmp/andor-probe-server.log 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null; rm -rf "$PROFILE_DIR"' EXIT

echo "waiting for :$PORT ..."
for ((i = 0; i < 200; i++)); do
  (echo >"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null && break
  sleep 0.1
done
if ! (echo >"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then
  echo ">>> the probe server never came up on :$PORT"
  cat /tmp/andor-probe-server.log
  exit 1
fi

for probe in idb-probe.html worker-probe.html virtualtime-probe.html \
  'worker-loop-probe.html?hold=0' 'worker-loop-probe.html?hold=6000' \
  'worker-loop-probe.html?hold=20000' \
  'worker-loop-probe.html?hold=0&yield=message' \
  'worker-loop-probe.html?hold=6000&yield=message'; do
  echo
  echo "== $probe =="
  out=$(chromium --headless=new --disable-gpu --user-data-dir="$PROFILE_DIR" \
    --virtual-time-budget=10000 --dump-dom "http://127.0.0.1:$PORT/$probe" 2>/dev/null)
  if grep -q '<title>127.0.0.1' <<<"$out"; then
    echo ">>> Chromium showed its own error page — the probe never loaded."
    continue
  fi
  sed -n '/<pre/,/<\/pre>/p' <<<"$out" | sed -e 's/<[^>]*>//g' -e '/^$/d'
done
