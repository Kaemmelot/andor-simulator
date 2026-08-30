#!/usr/bin/env bash
# THROWAWAY — builds the spike and reports the EMITTED weight, which is the
# thing 09's research could not establish (it had no build, so its figures were
# compiler inputs and uncompiled sources: ordering, not magnitude).
#
# Claude cannot run this: strictly-confined snap, no exec of host binaries.
#   ! bash .scratch/andor-simulator/prototype/bundle-budget/build.sh
set -u
cd "$(dirname "$0")" || exit 1

echo "== 1. install =="
if ! command -v pnpm >/dev/null 2>&1; then
  echo "pnpm not found. Try:  corepack enable && corepack prepare pnpm@latest --activate"
  exit 1
fi
pnpm install --prefer-offline || { echo ">>> install failed — paste the output back"; exit 1; }

echo
echo "== 2. build =="
rm -rf dist
pnpm build || { echo ">>> build failed — paste the output back"; exit 1; }

echo
echo "== 3. emitted weight =="
python3 - <<'PY'
import os, gzip, subprocess, io, json

root = 'dist'
rows = []
for dirpath, _, files in os.walk(root):
    for f in files:
        p = os.path.join(dirpath, f)
        rel = os.path.relpath(p, root)
        raw = os.path.getsize(p)
        with open(p, 'rb') as fh:
            data = fh.read()
        gz = len(gzip.compress(data, 9))
        try:
            br = len(subprocess.run(['brotli', '-c', '-q', '11', p],
                                    capture_output=True, check=True).stdout)
        except Exception:
            br = None
        rows.append((rel, raw, gz, br))

def kind(name):
    if name.endswith('.map'): return 'sourcemap'
    if name.endswith('.woff2'): return 'font'
    # @fontsource ships a woff fallback beside every woff2. No browser that can
    # run Svelte 5 needs it, and 09 puts the fonts in public/fonts/ by hand,
    # so it would never exist in the app. Counted separately, never in a total.
    if name.endswith('.woff'): return 'font (woff fallback, would not ship)'
    if name.endswith('.css'): return 'css'
    if 'sw.js' in name or 'workbox' in name: return 'service worker'
    if name.endswith('.webmanifest') or name.endswith('.json'): return 'manifest'
    if name.endswith('.html'): return 'html'
    if name.endswith('.js'): return 'js'
    return 'other'

def kb(n): return '-' if n is None else f'{n/1024:.1f}'

rows.sort(key=lambda r: -r[2])
print()
print('| file | kind | raw kB | gzip kB | brotli kB |')
print('| --- | --- | --: | --: | --: |')
for rel, raw, gz, br in rows:
    print(f'| {rel} | {kind(rel)} | {kb(raw)} | {kb(gz)} | {kb(br)} |')

tot = {}
for rel, raw, gz, br in rows:
    k = kind(rel)
    a, b, c = tot.get(k, (0, 0, 0))
    tot[k] = (a + raw, b + gz, c + (br or 0))

print()
print('| kind | raw kB | gzip kB | brotli kB |')
print('| --- | --: | --: | --: |')
for k in sorted(tot):
    raw, gz, br = tot[k]
    print(f'| {k} | {kb(raw)} | {kb(gz)} | {kb(br)} |')

EXCLUDE = ('sourcemap', 'font (woff fallback, would not ship)')
ship = [r for r in rows if kind(r[0]) not in EXCLUDE]
print()
print(f'**Shipped total (sourcemaps and the woff fallback excluded): '
      f'{sum(r[1] for r in ship)/1024:.1f} kB raw, '
      f'{sum(r[2] for r in ship)/1024:.1f} kB gzip, '
      f'{sum(r[3] or 0 for r in ship)/1024:.1f} kB brotli** — this is what the service '
      f'worker precaches.')

# the initial payload: html + the entry js + its css + the fonts
first = [r for r in ship if kind(r[0]) in ('html', 'css', 'font')
         or (kind(r[0]) == 'js' and 'assets/index' in r[0])]
print(f'**First paint payload (html + entry js + css + both fonts): '
      f'{sum(r[2] for r in first)/1024:.1f} kB gzip, '
      f'{sum(r[3] or 0 for r in first)/1024:.1f} kB brotli.**')

fonts = [r for r in ship if kind(r[0]) == 'font']
print(f'**Fonts: {len(fonts)} files, {sum(r[1] for r in fonts)/1024:.1f} kB raw** '
      f'(09 researched 38.1 kB; woff2 is already compressed, so gzip buys nothing).')

css = [r for r in ship if kind(r[0]) == 'css']
print(f'**Emitted CSS: {sum(r[1] for r in css)/1024:.1f} kB raw, '
      f'{sum(r[2] for r in css)/1024:.1f} kB gzip** — Tailwind v4 with the theme zeroed.')
PY

echo
echo "== 4. where the entry chunk's weight comes from =="
echo "(a second build, one chunk per dependency — for ATTRIBUTION only."
echo " The single-chunk build above is the number that ships.)"
rm -rf dist-split
SPLIT=1 pnpm exec vite build --outDir dist-split --emptyOutDir 2>&1 \
  | grep -E "dist-split/assets/(vendor|engine|index)" || echo "  (split build failed — not fatal)"

echo
echo "Done. dist/ is the build; node_modules/, dist/ and dist-split/ are gitignored."
