#!/usr/bin/env bash
# Regenerates the PWA icons from the one SVG source (spec §15.4). The PNGs are committed, so the
# build never needs a rasteriser; only run this after swapping public/icons/icon.svg.
# The mark sits inside the maskable safe zone, so one render serves both `any` and `maskable`.
set -euo pipefail
cd "$(dirname "$0")/../public/icons"
rsvg-convert -w 192 -h 192 icon.svg -o icon-192.png
rsvg-convert -w 512 -h 512 icon.svg -o icon-512.png
rsvg-convert -w 512 -h 512 icon.svg -o icon-maskable-512.png
rsvg-convert -w 180 -h 180 icon.svg -o apple-touch-icon.png
