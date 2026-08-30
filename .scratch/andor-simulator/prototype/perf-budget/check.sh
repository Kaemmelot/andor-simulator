#!/usr/bin/env bash
# THROWAWAY — syntax-checks the spike, screenshots the page, and runs the whole
# suite headlessly for a DESKTOP baseline.
#
# Claude cannot run this: it lives in a strictly-confined snap and may not exec
# host binaries. Run it yourself:
#   ! bash .scratch/andor-simulator/prototype/perf-budget/check.sh
#
# The phone number is the one the ticket actually needs — see serve.sh.
set -u
cd "$(dirname "$0")" || exit 1
OUT=out; rm -rf "$OUT"; mkdir -p "$OUT"

echo "== 1. does it parse? =="
node --check engine.js && echo "  engine.js      OK"
node --check bench-node.js && echo "  bench-node.js  OK"
node -e '
const fs = require("fs");
const s = fs.readFileSync("index.html", "utf8");
const m = [...s.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
if (!m.length) { console.log("  index.html     NO INLINE SCRIPT FOUND"); process.exit(1); }
m.forEach((x, i) => {
  try { new Function(x[1]); console.log("  index.html #" + (i+1) + "   OK"); }
  catch (e) { console.log("  index.html #" + (i+1) + "   SYNTAX ERROR: " + e.message); process.exit(1); }
});
' || { echo ">>> stopped: fix the syntax error first"; exit 1; }

echo
echo "== 2. desktop baseline (node, the same suite the page runs) =="
node bench-node.js contested 10000 | tee "$OUT/desktop-contested.md"
echo
node bench-node.js dragon4 10000 | tee "$OUT/desktop-dragon4.md" | tail -16
echo
node bench-node.js stalemate 10000 | tee "$OUT/desktop-stalemate.md" | tail -16

echo
echo "== 3. screenshots, so the page can be looked at =="
URL="file://$PWD/index.html"
for spec in "page-390 390 1600" "page-1440 1440 1100"; do
  set -- $spec
  chromium --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --virtual-time-budget=8000 --window-size="$2,$3" \
    --screenshot="$OUT/$1.png" "$URL" >/dev/null 2>>"$OUT/chromium.log"
  echo "  $1.png (${2}x${3})"
done

echo
echo "== 4. runtime errors (if any) =="
chromium --headless=new --disable-gpu --enable-logging=stderr --v=0 \
  --virtual-time-budget=8000 --dump-dom "$URL" \
  >"$OUT/dom.html" 2>"$OUT/console.txt"
grep -iE "uncaught|is not defined|typeerror|syntaxerror" "$OUT/console.txt" | head -20 || true
echo "  (dom bytes: $(wc -c <"$OUT/dom.html"))"

echo
echo "== done — files in $PWD/$OUT =="
ls -1 "$OUT"
