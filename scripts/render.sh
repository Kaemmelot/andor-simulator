#!/usr/bin/env bash
# The render harness (ticket 11, spec §13.9): builds the app, screenshots it headlessly in both
# palettes at all four text sizes, greps for runtime console errors, and runs the contrast pass
# (spec §13.10) against the real rendered pixels — texture overlay included.
#
# Claude cannot run this: it lives in a strictly-confined snap and cannot exec the host's node,
# chromium or python. Run it yourself:  ! bash scripts/render.sh
set -u
cd "$(dirname "$0")/.." || exit 1

OUT=scripts/shots
PORT=8934
rm -rf "$OUT"
mkdir -p "$OUT"

# Every chromium invocation below gets this same fresh, disposable profile — contrast-harness.html
# is the one file in this pipeline with a stable filename (everything else is Vite content-hashed),
# so it's the one thing a persistent default profile's disk cache can silently keep serving stale
# across runs. Confirmed by hand: every edit to that file produced byte-identical contrast-pass
# output until this was added.
PROFILE_DIR="$(mktemp -d)"
CACHE_DIR="$(mktemp -d)"
CHROMIUM_FLAGS=(--headless=new --disable-gpu --user-data-dir="$PROFILE_DIR" --disk-cache-dir="$CACHE_DIR")

echo "== build =="
pnpm build || { echo ">>> build failed"; exit 1; }
cp scripts/contrast-harness.html dist/contrast-harness.html

echo
echo "== node: do the built bundles even parse? =="
for f in dist/assets/*.js; do
  node --check "$f" && echo "  OK  $f" || echo "  SYNTAX ERROR  $f"
done

echo
echo "== serving dist/ on :$PORT =="
python3 -m http.server "$PORT" --directory dist >"$OUT/server.log" 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null; rm -rf "$PROFILE_DIR" "$CACHE_DIR"' EXIT
BASE="http://127.0.0.1:$PORT"

# Wait for the socket to actually accept, rather than sleeping a guessed interval. The guess used
# to be `sleep 1`, and it was wrong: python's interpreter start plus imports took longer than that,
# and because a refused navigation returns *instantly* (there is no page to wait for), the first
# seven chromium invocations tore through the dead port in about two seconds. They rendered
# Chromium's ERR_CONNECTION_REFUSED page — silently, because a failed navigation still writes a
# perfectly valid PNG. Three combos' worth of output were error pages that this script reported as
# fine. python's http.server listens before it serves, so a successful connect means ready.
echo "waiting for :$PORT ..."
for ((i = 0; i < 200; i++)); do
  (echo >"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null && break
  sleep 0.1
done
if ! (echo >"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then
  echo ">>> the dist/ server never came up on :$PORT — see $OUT/server.log"
  exit 1
fi

RUN_FAILED=0

# Chromium exits 0 when a navigation fails and writes a perfectly valid PNG of its own
# ERR_CONNECTION_REFUSED page, so neither the exit code nor the file's existence proves the
# screenshot shows the app. The server's access log does. Count this combo's requests either side
# of the invocation: one more line means the page was really fetched and really rendered.
served_count() { # query -> how many times index.html?query has been requested so far
  local n
  n=$(grep -cF "GET /index.html?$1 HTTP" "$OUT/server.log" 2>/dev/null)
  echo "${n:-0}"
}

screenshot() { # name, width, height, query
  local before after
  before=$(served_count "$4")
  chromium "${CHROMIUM_FLAGS[@]}" --hide-scrollbars --force-device-scale-factor=1 \
    --virtual-time-budget=6000 --window-size="$2,$3" \
    --screenshot="$OUT/$1.png" "$BASE/index.html?$4" >/dev/null 2>>"$OUT/chromium.log"
  after=$(served_count "$4")
  if [ "$after" -le "$before" ]; then
    echo "  $1.png  >>> NOT THE APP — index.html?$4 was never fetched (error page captured)"
    RUN_FAILED=1
    return
  fi
  echo "  $1.png  (${2}x${3})"
}

contrast_nodes() { # name, width, height, query -> writes $OUT/$1.contrast.log AND $OUT/$1.contrast.png
  # The width and height go to the harness page as query params, not just to --window-size:
  # Chromium's JS-visible viewport catches up to --window-size asynchronously, well after `load`
  # and even after `fonts.ready`, so anything sized off `window.innerWidth` lays out against a
  # stale default (measured 500x813 for a requested 390x900) while the screenshot's compositor
  # already has the real size. The harness pins its iframe to these exact pixel dimensions
  # instead, which takes the outer window out of the layout entirely — see the comment at the top
  # of contrast-harness.html. Two invocations, not one combined --screenshot+--dump-dom call:
  # they're independent runs of a now-deterministic page, so the rects and the pixels agree.
  local url="$BASE/contrast-harness.html?w=$2&h=$3&$4"
  for attempt in 1 2 3; do
    chromium "${CHROMIUM_FLAGS[@]}" --hide-scrollbars --force-device-scale-factor=1 \
      --virtual-time-budget=10000 --window-size="$2,$3" \
      --dump-dom "$url" \
      >"$OUT/$1.contrast.log" 2>>"$OUT/chromium.log"
    grep -q 'contrast-result\|contrast-error' "$OUT/$1.contrast.log" && break
  done
  chromium "${CHROMIUM_FLAGS[@]}" --hide-scrollbars --force-device-scale-factor=1 \
    --virtual-time-budget=10000 --window-size="$2,$3" \
    --screenshot="$OUT/$1.contrast.png" "$url" >/dev/null 2>>"$OUT/chromium.log"
}

echo
echo "== warming up chromium (first launch is the slow one) =="
# Hits the exact iframe-nested path the contrast pass depends on, not just a bare page — the
# nested navigation is what was still racing the virtual clock on the very first invocation.
chromium "${CHROMIUM_FLAGS[@]}" --virtual-time-budget=10000 \
  --dump-dom "$BASE/contrast-harness.html?w=390&h=900&theme=parchment&size=16" \
  >/dev/null 2>>"$OUT/chromium.log"

echo
echo "== screenshots + contrast pass =="
COMBOS=(
  "parchment-16 390 900 theme=parchment&size=16"
  "parchment-18 390 900 theme=parchment&size=18"
  "parchment-21 390 900 theme=parchment&size=21"
  "parchment-24 390 900 theme=parchment&size=24"
  "leather-16   390 900 theme=leather&size=16"
  "leather-18   390 900 theme=leather&size=18"
  "leather-21   390 900 theme=leather&size=21"
  "leather-24   390 900 theme=leather&size=24"
  "parchment-1440 1440 900 theme=parchment&size=16"
  "leather-1440   1440 900 theme=leather&size=16"
)
for combo in "${COMBOS[@]}"; do
  read -r name w h query <<<"$combo"
  screenshot "$name" "$w" "$h" "$query"
  contrast_nodes "$name" "$w" "$h" "$query"
  node scripts/contrast.mjs "$name" "$OUT/$name.contrast.log" "$OUT/$name.contrast.png" "$w" "$h" ||
    RUN_FAILED=1
done

echo
echo "== runtime errors (if any) =="
chromium "${CHROMIUM_FLAGS[@]}" --enable-logging=stderr --v=0 \
  --virtual-time-budget=6000 --dump-dom "$BASE/index.html" \
  >"$OUT/dom.html" 2>"$OUT/console.txt"
grep -iE "uncaught|is not defined|typeerror|syntaxerror" "$OUT/console.txt" | head -20 || true
echo "(dom bytes: $(wc -c <"$OUT/dom.html"))"

echo
echo "== done — files in $PWD/$OUT =="
ls -1 "$OUT"
if [ "$RUN_FAILED" -ne 0 ]; then
  echo
  echo ">>> the harness reported failures above. A contrast failure is a token to fix — the token"
  echo ">>> yields, never the language (spec §13.10). A load failure means the run proved nothing."
  exit 1
fi
