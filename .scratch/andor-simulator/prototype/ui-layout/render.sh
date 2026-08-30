#!/usr/bin/env bash
# THROWAWAY — renders the prototype headlessly so Claude can see it.
# Claude cannot run this: it lives in a strictly-confined snap and may not exec host binaries.
# Run it yourself:  ! bash .scratch/andor-simulator/prototype/ui-layout/render.sh
set -u
cd "$(dirname "$0")" || exit 1
OUT=shots; rm -rf "$OUT"; mkdir -p "$OUT"
URL="file://$PWD/index.html"

echo "== node: does the script even parse? =="
node -e '
const fs=require("fs");
const s=fs.readFileSync("index.html","utf8");
const js=s.match(/<script>([\s\S]*)<\/script>/)[1];
try{ new Function(js); console.log("OK — JS parses"); }
catch(e){ console.log("SYNTAX ERROR:", e.message); process.exit(1); }
' || echo ">>> stopped: fix the syntax error first"

shot(){ # name, width, height, query
  chromium --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --virtual-time-budget=6000 --window-size="$2,$3" \
    --screenshot="$OUT/$1.png" "$URL?$4" >/dev/null 2>>"$OUT/chromium.log"
  echo "  $1.png  (${2}x${3})"
}

echo "== screenshots =="
shot c-390-hero      390  1500 "variant=C"
shot c-390-settings  390  1500 "variant=C&sel=settings"
shot c-390-play      390  1500 "variant=C&mode=play"
shot c-390-history   390  1500 "variant=C&drawer=1"
shot c-390-leather   390  1500 "variant=C&theme=leather"
shot c-1440-hero    1440  1100 "variant=C"
shot c-1440-history 1440  1100 "variant=C&drawer=1"
shot c-1440-running 1440  1100 "variant=C&running=1"
shot c-1440-leather 1440  1100 "variant=C&theme=leather&sel=settings"
shot a-1440         1440  1100 "variant=A"
shot b-1440         1440  1100 "variant=B"

echo "== runtime errors (if any) =="
chromium --headless=new --disable-gpu --enable-logging=stderr --v=0 \
  --virtual-time-budget=6000 --dump-dom "$URL?variant=C" \
  >"$OUT/dom.html" 2>"$OUT/console.txt"
grep -iE "uncaught|is not defined|typeerror|syntaxerror" "$OUT/console.txt" | head -20 || true
echo "(dom bytes: $(wc -c <"$OUT/dom.html"))"

echo "== done — files in $PWD/$OUT =="
ls -1 "$OUT"
