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
# scripts/serve.py, not `python3 -m http.server`: same static serving plus the `/__wait`
# endpoint the rail combos need, and threaded so a sleeping request cannot stall the worker chunk
# loading on another connection.
python3 scripts/serve.py "$PORT" dist >"$OUT/server.log" 2>&1 &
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
    grep -q '<pre id="contrast-result">\|<pre id="contrast-error">' "$OUT/$1.contrast.log" && break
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
  --dump-dom "$BASE/contrast-harness.html?w=390&h=900&theme=parchment&size=16&storage=memory" \
  >/dev/null 2>>"$OUT/chromium.log"

echo
echo "== screenshots + contrast pass =="
COMBOS=(
  "parchment-16 390 900 theme=parchment&size=16&storage=memory"
  "parchment-18 390 900 theme=parchment&size=18&storage=memory"
  "parchment-21 390 900 theme=parchment&size=21&storage=memory"
  "parchment-24 390 900 theme=parchment&size=24&storage=memory"
  "leather-16   390 900 theme=leather&size=16&storage=memory"
  "leather-18   390 900 theme=leather&size=18&storage=memory"
  "leather-21   390 900 theme=leather&size=21&storage=memory"
  "leather-24   390 900 theme=leather&size=24&storage=memory"
  "parchment-1440 1440 900 theme=parchment&size=16&storage=memory"
  "leather-1440   1440 900 theme=leather&size=16&storage=memory"
)
for combo in "${COMBOS[@]}"; do
  read -r name w h query <<<"$combo"
  screenshot "$name" "$w" "$h" "$query"
  contrast_nodes "$name" "$w" "$h" "$query"
  node scripts/contrast.mjs "$name" "$OUT/$name.contrast.log" "$OUT/$name.contrast.png" "$w" "$h" ||
    RUN_FAILED=1
done

echo
echo '== screenshots with a panel open (?panel=… — the app starts with all of them closed) =='
# These carry the full contrast pass, not just a screenshot. The combos above cannot stand in for
# them: with every panel closed, the densest markup in the app never renders at all, and several
# tokens are reachable only here — the herb chip's holder line (ink-soft inside a dimmed chip),
# the use pips in wax, the dashed border of an item that is carried but inert, and the willpower
# strip's unselectable 0 in ink-faint. Wax and ink-faint are both tokens §13.8 had to re-tune for
# the leather palette, so each panel is shot in *both* palettes; a token that fails only on
# leather is exactly the failure this pass exists to catch.
# Tall on purpose. At 1000 px the hero panel was cut off two lines above its item row — the
# densest, most easily-broken markup in the app, and the whole reason these combos exist — and
# every node past the cut is a node the contrast pass reports as "below the fold" rather than
# scoring. The frame is a screenshot, not a phone: making it tall costs nothing and buys both.
PANEL_COMBOS=(
  "hero-parchment-1440   1440 2000 theme=parchment&size=16&panel=hero:warrior&storage=memory"
  "hero-leather-1440     1440 2000 theme=leather&size=16&panel=hero:warrior&storage=memory"
  "hero-parchment-390-24  390 3200 theme=parchment&size=24&panel=hero:warrior&storage=memory"
  "hero-leather-390-24    390 3200 theme=leather&size=24&panel=hero:warrior&storage=memory"
  "creature-parchment-1440 1440 1600 theme=parchment&size=16&panel=creature&storage=memory"
  "creature-leather-1440   1440 1600 theme=leather&size=16&panel=creature&storage=memory"
)
for combo in "${PANEL_COMBOS[@]}"; do
  read -r name w h query <<<"$combo"
  screenshot "$name" "$w" "$h" "$query"
  contrast_nodes "$name" "$w" "$h" "$query"
  node scripts/contrast.mjs "$name" "$OUT/$name.contrast.log" "$OUT/$name.contrast.png" "$w" "$h" ||
    RUN_FAILED=1
done

echo
echo '== the round sheet, stepped (?sheet=N — an unstepped sheet has no dice in it) =='
# `play`'s own dense surface (spec §10.2): a resolved row, the head's hours and modifier lines, the
# rules remark on the brew affordance, and — on the round that has closed — the creature's row and
# the foot's second number. None of it exists before `Next` has been pressed, so this is the sheet's
# equivalent of `run=` for the rail. Two steps lands the first rows; twelve carries a four-hero
# round past its end (the archer blocks once per die he rolls), which is the only state in which the
# creature's own value and `Apply` are on screen — against a troll with the health to outlast the
# round, because a fight that is over has an outcome block (ticket 17) rather than an `Apply`.
# `sheetHead=open` expands the head, which is a one-line summary until tapped.
SHEET_COMBOS=(
  "sheet-parchment-1440  1440 1600 theme=parchment&size=16&sheet=2&storage=memory"
  "sheet-leather-1440    1440 1600 theme=leather&size=16&sheet=2&storage=memory"
  "sheet-parchment-390-24 390 3200 theme=parchment&size=24&sheet=2&sheetHead=open&storage=memory"
  "sheet-leather-390-24   390 3200 theme=leather&size=24&sheet=2&sheetHead=open&storage=memory"
  "sheet-applied-parchment-1440 1440 1600 theme=parchment&size=16&sheet=12&sheetHead=open&creature=troll&creatureHealth=60&storage=memory"
  "sheet-applied-leather-1440   1440 1600 theme=leather&size=16&sheet=12&sheetHead=open&creature=troll&creatureHealth=60&storage=memory"
)
for combo in "${SHEET_COMBOS[@]}"; do
  read -r name w h query <<<"$combo"
  screenshot "$name" "$w" "$h" "$query"
  contrast_nodes "$name" "$w" "$h" "$query"
  node scripts/contrast.mjs "$name" "$OUT/$name.contrast.log" "$OUT/$name.contrast.png" "$w" "$h" ||
    RUN_FAILED=1
done

echo
echo '== the rail, with numbers in it (?run=… — tier 1/2/3 exist only after a run) =='
# The rail is the app (spec §8: "win chance is the app; everything else is supporting detail") and
# until now it was the one surface the harness never photographed: with no run, tier 1 reads "run
# to see the odds" and the bars, the per-hero table and the histogram do not exist in the DOM at
# all. 2 000 fights, not the user's 10 000 — enough for real Wilson intervals, fast enough that
# the worker finishes well inside the virtual-time budget.
RUN_COMBOS=(
  "rail-parchment-1440  1440 1400 theme=parchment&size=16&run=2000&storage=memory"
  "rail-leather-1440    1440 1400 theme=leather&size=16&run=2000&storage=memory"
  "rail-parchment-390-24 390 2400 theme=parchment&size=24&run=2000&storage=memory"
  "rail-leather-390-24   390 2400 theme=leather&size=24&run=2000&storage=memory"
)
# These go through the contrast harness for their *pixels* too, rather than `screenshot()`: only
# the harness page holds the virtual clock (see its `holdTheClock`), so a direct screenshot of
# index.html would catch the rail mid-run no matter how long the budget is. `$name.contrast.png`
# is a screenshot of the app in a pinned iframe — the same pixels, taken by a page that waits.
for combo in "${RUN_COMBOS[@]}"; do
  read -r name w h query <<<"$combo"
  contrast_nodes "$name" "$w" "$h" "$query"
  if node scripts/contrast.mjs "$name" "$OUT/$name.contrast.log" "$OUT/$name.contrast.png" "$w" "$h"; then
    cp "$OUT/$name.contrast.png" "$OUT/$name.png"
    echo "  $name.png  (${w}x${h})"
  else
    RUN_FAILED=1
  fi
done

echo
echo "== did the app actually render? =="
# The screenshots above prove the *page* was fetched, not that the app got past its loading
# paragraph — and for three tickets it did not: `createAppState` awaits IndexedDB, and under
# --virtual-time-budget the page's clock fast-forwards past the open before it can settle (IDB
# itself works fine here — see .scratch/andor-simulator-build/probes/idb-probe.html), so every shot was of
# "Wird geladen ...". The app now falls back to an in-memory store (spec §14.10), and this is the
# check that keeps that regression from ever being silent again: a harness that cannot prove it
# measured the app must fail, not report clean.
chromium "${CHROMIUM_FLAGS[@]}" --virtual-time-budget=6000 \
  --dump-dom "$BASE/index.html?theme=parchment&size=16&panel=hero:warrior&storage=memory" \
  >"$OUT/rendered.html" 2>>"$OUT/chromium.log"
if grep -q 'class="p-6"' "$OUT/rendered.html"; then # the loading paragraph, and nothing else
  echo ">>> the app is still on its loading paragraph — every screenshot above is of that, not"
  echo ">>> of the app. See .scratch/andor-simulator-build/probes/idb-probe.html."
  RUN_FAILED=1
elif ! grep -q 'data-app-ready="true"' "$OUT/rendered.html"; then
  echo ">>> the app never set data-app-ready — it did not mount. See $OUT/rendered.html."
  RUN_FAILED=1
else
  echo "  the app mounted (data-app-ready is set)"
fi

# The `run=` combos above are only worth their runtime if the numbers really arrived; the contrast
# harness refuses to measure without `data-run-complete`, and this says so in the run's own log
# rather than leaving it implicit in a screenshot nobody opens.
# Through the harness page, for the same reason the screenshots are: a direct load of index.html
# gets no clock hold and would always report failure here. `contrast-result` is only ever emitted
# after both `data-app-ready` and `data-run-complete` were seen inside the iframe.
chromium "${CHROMIUM_FLAGS[@]}" --virtual-time-budget=10000 \
  --dump-dom "$BASE/contrast-harness.html?w=1440&h=1400&theme=parchment&size=16&run=2000&storage=memory" \
  >"$OUT/rendered-run.html" 2>>"$OUT/chromium.log"
# `<pre id="contrast-result">`, not the bare word: the harness page's own inline script *contains*
# the string `contrast-result`, so a substring grep matches every dump it ever produces and this
# check reported success while the rail was empty. An assertion that cannot fail is worse than no
# assertion — it is the thing it was written to prevent, wearing its uniform.
if grep -q '<pre id="contrast-result">' "$OUT/rendered-run.html"; then
  echo "  a run finished and the rail has numbers in it"
else
  echo ">>> ?run=2000 never completed — the rail screenshots show an empty column."
  RUN_FAILED=1
fi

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
