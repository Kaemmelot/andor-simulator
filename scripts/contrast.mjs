#!/usr/bin/env node
// Scores every text node the contrast harness found against its real screenshot pixels (spec
// §13.9's contrast pass, §13.10's 4.5:1 body / 3:1 large-text rule) — texture overlay included,
// because it's a real screenshot. Called by render.sh once per (theme, size) combo; never run
// directly. Requires ImageMagick (`identify` + `convert`) on PATH for the pixel sampling.
//
//   node scripts/contrast.mjs <name> <dump-dom-file> <screenshot.png> <width> <height>

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [, , name, logPath, pngPath, expectWArg, expectHArg] = process.argv;
if (!name || !logPath || !pngPath || !expectWArg || !expectHArg) {
  console.error('usage: contrast.mjs <name> <dump-dom-file> <screenshot.png> <width> <height>');
  process.exit(2);
}
const expectW = Number(expectWArg);
const expectH = Number(expectHArg);

function fail(message) {
  console.error(`${name}: ${message}`);
  process.exit(2);
}

try {
  execFileSync('identify', ['-version'], { stdio: 'ignore' });
} catch {
  fail('ImageMagick was not found on PATH — install it to run the contrast pass.');
}

function srgbToLinear(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}
function luminance([r, g, b]) {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}
function contrastRatio(rgbA, rgbB) {
  const [l1, l2] = [luminance(rgbA), luminance(rgbB)].sort((a, b) => b - a);
  return (l1 + 0.05) / (l2 + 0.05);
}
function parseCssColor(css) {
  const m = css.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1].split(',').map((s) => parseFloat(s));
  return [parts[0], parts[1], parts[2]];
}

// --- the screenshot, decoded once ------------------------------------------------------------
// One raw decode beats one `convert` per sample point: the mode-of-the-box background sampling
// below reads hundreds of pixels per text node, which as separate ImageMagick invocations would
// cost minutes per run. `-alpha off` guarantees exactly 3 bytes per pixel.
const dims = execFileSync('identify', ['-format', '%w %h', `${pngPath}[0]`], {
  stdio: ['ignore', 'pipe', 'ignore'],
})
  .toString()
  .trim()
  .split(/\s+/)
  .map(Number);
const [imgW, imgH] = dims;
if (!imgW || !imgH) {
  fail(`could not read the dimensions of ${pngPath}.`);
}

// The harness pins the app's iframe to expectW x expectH at the screenshot's origin, so the
// screenshot only has to be at least that big for the rects to address real pixels. It may be
// larger — Chromium's window sizing is not always exact, and that is harmless here.
if (imgW < expectW) {
  fail(
    `screenshot is ${imgW}x${imgH} but the harness laid the app out at ${expectW}px wide — ` +
      `the rects would address pixels outside the image. Not scoring this combo.`,
  );
}

const decodeArgs = [`${pngPath}[0]`, '-alpha', 'off', '-depth', '8', 'RGB:-'];
const pixels = execFileSync('convert', decodeArgs, {
  stdio: ['ignore', 'pipe', 'ignore'], // IMv7's "convert is deprecated" nag goes to stderr
  maxBuffer: 256 * 1024 * 1024,
});
const expectedBytes = imgW * imgH * 3;
if (pixels.length < expectedBytes) {
  fail(`decoded ${pixels.length} bytes of a ${imgW}x${imgH} image, expected ${expectedBytes}.`);
}

function pixelAt(x, y) {
  const i = (y * imgW + x) * 3;
  return [pixels[i], pixels[i + 1], pixels[i + 2]];
}

// The background behind a text node is the *most common* color inside its box, not the color at
// some hand-picked corner. Corner sampling was the harness's other fragility: 3px in from the
// top-left lands in a button's padding but on a tight <legend>'s first glyph stroke. Glyphs cover
// a minority of any text box's area, so the modal color is the paint behind them — and taking it
// from the real screenshot keeps the texture overlay and its feTurbulence noise in the number,
// which is what spec §13.10 asks for. Colors are bucketed to 8-per-channel so the noise doesn't
// shatter the ground into hundreds of singleton buckets, then averaged within the winning bucket
// to recover a representative color at full precision.
function sampleBackground(node) {
  const x0 = Math.max(0, node.x + 1);
  const y0 = Math.max(0, node.y + 1);
  const x1 = Math.min(imgW, node.x + node.w - 1);
  const y1 = Math.min(imgH, node.y + node.h - 1);
  if (x1 <= x0 || y1 <= y0) return null;

  const stepX = Math.max(1, Math.floor((x1 - x0) / 60));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 60));
  const buckets = new Map();
  for (let y = y0; y < y1; y += stepY) {
    for (let x = x0; x < x1; x += stepX) {
      const [r, g, b] = pixelAt(x, y);
      const key = (r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3);
      let bucket = buckets.get(key);
      if (!bucket) buckets.set(key, (bucket = { n: 0, r: 0, g: 0, b: 0 }));
      bucket.n++;
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
    }
  }
  let best = null;
  for (const bucket of buckets.values()) {
    if (!best || bucket.n > best.n) best = bucket;
  }
  if (!best) return null;
  return [best.r / best.n, best.g / best.n, best.b / best.n];
}

// --- the harness's own report ------------------------------------------------------------------
// logPath is `chromium --dump-dom`'s stdout — the rendered DOM, including the
// <pre id="contrast-result"> the harness page appended. URL-encoded, so there is no HTML-escaping
// ambiguity (`"`, `<`, `>`, `&` all become plain %XX) to un-parse on the way back out.
const log = readFileSync(logPath, 'utf8');
const match = log.match(/<pre id="contrast-result">([^<]*)<\/pre>/);
if (!match) {
  const errorMatch = log.match(/<pre id="contrast-error">([^<]*)<\/pre>/);
  fail(
    errorMatch
      ? `the harness page threw: ${errorMatch[1]}`
      : `no #contrast-result in ${logPath} — did the harness page load?`,
  );
}
const { meta, nodes } = JSON.parse(decodeURIComponent(match[1]));

// A plausibility floor on what was measured at all, which the `checked === 0` guard at the bottom
// is too weak to be: this harness renders exactly one app, and its narrowest screen still carries
// the rail, the roster and the config row — dozens of text nodes. When it came back with *one*,
// that one was "Wird geladen ...", and the run reported a clean contrast pass over a loading
// message. A number this low means the page under measurement is not the app.
const MIN_PLAUSIBLE_NODES = 10;
if (nodes.length < MIN_PLAUSIBLE_NODES) {
  fail(
    `only ${nodes.length} text node(s) in the whole page (expected at least ` +
      `${MIN_PLAUSIBLE_NODES}) — this is not the app. First: ` +
      `${nodes.map((node) => `"${node.text}"`).join(', ') || '(none)'}`,
  );
}

// The iframe is pinned in CSS pixels, so this should be exact. If it ever isn't, the rects below
// describe a layout the screenshot does not show, and every ratio computed from them is fiction —
// which is precisely the failure mode this harness shipped with, silently, before the pinning:
// the app laid out against the outer window's stale 500px viewport while the screenshot showed
// the correct 390px one, and the mismatch surfaced as contrast failures rather than as an error.
// Refusing to score is the point: a measurement that cannot be trusted must not produce a verdict.
if (meta.frameW !== expectW || meta.frameH !== expectH) {
  fail(
    `the app was laid out at ${meta.frameW}x${meta.frameH}, not the requested ` +
      `${expectW}x${expectH} (outer window reported ${meta.outerW}x${meta.outerH}). ` +
      `Rects and pixels disagree — not scoring this combo.`,
  );
}

// A colour emoji paints its own pixels across its whole rect, so the "background" sampled behind
// one is the glyph itself — the boar's hide, the cog's steel — and the computed `color` it is
// scored against is a colour that was never drawn. That is not a contrast measurement, it is a
// comparison between a glyph and the colour it ignores, and it read back as 2.04:1 and 2.95:1
// failures on nodes that are perfectly legible.
//
// This is §13.10's one carve-out, "genuinely non-informational pixels", and it is safe here for a
// reason the app guarantees rather than a hope: spec §13.4 requires **emoji + name, never emoji
// alone**, so no emoji in this app is ever the only carrier of anything. The test is deliberately
// narrow — U+2600–U+27BF and everything from U+1F000 up, plus the joiners — so the pips (`●○`,
// U+25CF/U+25CB), the fold arrows (`▴▾`) and `±`/`×` all stay scored. Widening it is how this
// carve-out would turn into a way to silence real failures.
const JOINERS = new Set([0xfe0e, 0xfe0f, 0x200d, 0x20e3]);
function isDecorativeGlyphs(text) {
  const points = [...text].map((char) => char.codePointAt(0));
  if (points.length === 0) return false;
  return points.every(
    (cp) =>
      JOINERS.has(cp) ||
      (cp >= 0x1f000 && cp <= 0x1ffff) ||
      (cp >= 0x2600 && cp <= 0x27bf) ||
      (cp >= 0x1f3fb && cp <= 0x1f3ff),
  );
}

// --- score ---------------------------------------------------------------------------------------
let failures = 0;
let checked = 0;
let offscreen = 0;
let decorative = 0;
for (const node of nodes) {
  if (isDecorativeGlyphs(node.text)) {
    decorative++;
    continue;
  }
  const fg = parseCssColor(node.color);
  if (!fg) continue;

  const bg = sampleBackground(node);
  if (!bg) {
    // Below the fold of a viewport-height screenshot: no pixels to score against. Counted and
    // reported rather than silently dropped, so a "clean" run can't mean "measured almost nothing".
    offscreen++;
    continue;
  }
  checked++;

  // WCAG "large text": ≥24px regular, or ≥18.66px (14pt) at semibold/bold or heavier — the app's
  // own weights are 400 and 600, so this is effectively "24px, or 600-weight at ≥18.66px".
  const isLarge =
    node.fontSizePx >= 24 || (node.fontSizePx >= 18.66 && Number(node.fontWeight) >= 600);
  const threshold = isLarge ? 3 : 4.5;

  const ratio = contrastRatio(fg, bg);
  if (ratio < threshold) {
    failures++;
    const hex = bg.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');
    console.log(
      `${name}: FAIL ${ratio.toFixed(2)}:1 (need ${threshold}:1) — <${node.tag}> "${node.text}" ` +
        `at ${node.x},${node.y} — ${node.color} on #${hex}`,
    );
  }
}

const skipped =
  (offscreen ? `, ${offscreen} below the fold` : '') +
  (decorative ? `, ${decorative} emoji not scored` : '');
const tally = `${checked} text nodes checked${skipped}`;
if (checked === 0) {
  fail(`no text nodes could be scored${skipped} — the harness measured nothing.`);
} else if (failures === 0) {
  console.log(`${name}: contrast pass clean (${tally})`);
} else {
  console.log(`${name}: ${failures} contrast failure(s) of ${tally}`);
  process.exitCode = 1;
}
