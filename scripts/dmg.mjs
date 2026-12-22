// Draws the .dmg window's background; the bundler picks it up from `bundle.macOS.dmg.background`.
// The window is a patch bay: sockets along the top, printed cables hanging from them, and the one
// solid lead is the instruction - patchbay plugs into Applications.
// The icon positions must match tauri.conf.json: Finder's coordinates and this canvas share an origin.
// The window there is 32 taller than this: Finder counts its title bar in the height, and the hint
// at the foot would be behind the edge.
// Light, not dark: Finder draws a .dmg's icon labels in black whatever the appearance.
// Written as one .svg and rasterised by sips at 1x and 2x, then joined into one .tiff by tiffutil,
// which is how Finder is told a background has a retina half - a bare PNG has no way to say so.
import { writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clamp, smooth, sdRoundRect } from "./draw.mjs";

const W = 660,
  H = 400;
const APP = [176, 214],
  APPS = [484, 214];

// ── the cables behind ──────────────────────────────────────
const JACKS = Array.from({ length: 8 }, (_, i) => [64 + i * 76, 50]);
// Light to dark: the lit side of a cable to the side in shade.
const BLUE = ["#e9f0ff", "#c8d8ff", "#9dbafd", "#7597f5", "#5a78e4"];
const PINK = ["#fff0ee", "#ffd8da", "#fbb6c4", "#ee93b0", "#d2789f"];
const PEACH = ["#fff6e6", "#ffe6c4", "#ffcf9b", "#f9b27c", "#e5936a"];
const LILAC = ["#f5efff", "#e2d5ff", "#c8b4fb", "#a991ee", "#8b74d8"];
const PAPER = ["#ffffff", "#f1f5ff", "#e2eaff"];
// Which sockets, how far it hangs, how thick, how square its bend. Later ones lie on top.
// Routed round the two icon labels: Finder prints those in black at y 285.
const CABLES = [
  { from: 0, to: 7, sag: 294, r: 13, bend: 7, ink: LILAC },
  { from: 2, to: 5, sag: 252, r: 13, bend: 3.4, ink: BLUE },
  { from: 1, to: 3, sag: 74, r: 11, bend: 2.6, ink: PEACH },
  { from: 4, to: 6, sag: 74, r: 11, bend: 2.6, ink: PINK },
].map((c) => {
  const [ax, ay] = JACKS[c.from],
    [bx] = JACKS[c.to];
  // Steep at the sockets and flat at the foot, as a hanging lead is.
  const line = Array.from({ length: 1201 }, (_, i) => {
    const t = i / 600 - 1;
    return [(ax + bx) / 2 + ((bx - ax) / 2) * t, ay + c.sag * (1 - Math.abs(t) ** c.bend)];
  });
  return { ...c, line };
});

// Ordered dithering: a dot is printed where the tone beats its cell's threshold.
const DOT = 2;
const threshold = (cx, cy) => {
  const bit = (n, i) => (n >> i) & 1;
  const at = (i) => 2 * (bit(cx, i) ^ bit(cy, i)) + bit(cy, i);
  return (4 * at(0) + at(1) + 0.5) / 16;
};

function dot(cx, cy) {
  const x = (cx + 0.5) * DOT,
    y = (cy + 0.5) * DOT;
  const t = threshold(cx, cy);
  const pick = (ink, tone) =>
    ink[Math.min(Math.floor(clamp(tone, 0, 1) * (ink.length - 1) + t), ink.length - 1)];
  let shadow = 0;
  for (const c of CABLES.toReversed()) {
    let best = Infinity,
      off;
    for (const [px, py] of c.line) {
      const d = (x - px) ** 2 + (y - py) ** 2;
      if (d < best) ((best = d), (off = [x - px, y - py]));
    }
    const d = Math.sqrt(best) / c.r;
    // Round: lit from the upper left, so the shade follows the offset across the cable.
    if (d < 1) return pick(c.ink, 0.42 + (off[0] * 0.5 + off[1] * 0.75) / c.r / 1.7 + shadow);
    // What lies on top darkens what is just under it.
    shadow = Math.max(shadow, 0.35 * smooth(1.7, 1, d));
  }
  // Paper, tinted in the middle and thinning out to white at the window's edge.
  const edge = -sdRoundRect(x, y, W / 2, H / 2, W / 2 - 10, H / 2 - 10, 80);
  return pick(PAPER, 0.62 * smooth(0, 110, edge) + shadow);
}

function print() {
  const paths = {};
  for (let cy = 0; cy < H / DOT; cy++) {
    for (let cx = 0; cx < W / DOT; cx++) {
      const c = dot(cx, cy);
      if (c !== "#ffffff") (paths[c] ??= []).push(`M${cx * DOT} ${cy * DOT}h2v2h-2z`);
    }
  }
  return Object.entries(paths).map(([c, d]) => `<path fill="${c}" d="${d.join("")}"/>`);
}

// ── in front ───────────────────────────────────────────────
const sockets = JACKS.map(
  ([x, y]) => `<circle cx="${x}" cy="${y}" r="15" fill="#fff"/>
  <circle cx="${x}" cy="${y}" r="11" fill="#fff" stroke="#1b2a66" stroke-width="5"/>
  <circle cx="${x}" cy="${y}" r="4" fill="#1b2a66"/>`,
);

// The lead: out of the icon, a slack loop between the two labels, and a plug about to go in.
const Y = APP[1];
const lead = `M${APP[0] + 40} ${Y}H252C292 ${Y} 284 ${Y + 46} 312 ${Y + 46}S332 ${Y} 366 ${Y}`;
const plug = `
  <rect x="362" y="${Y - 5}" width="10" height="10" rx="3" fill="#1b2a66"/>
  <rect x="370" y="${Y - 10}" width="28" height="20" rx="5" fill="url(#lead)"/>
  <rect x="374" y="${Y - 6.5}" width="20" height="3" rx="1.5" fill="#fff" opacity=".45"/>
  <path d="M398 ${Y - 4.5}h13l7 4.5l-7 4.5h-13z" fill="#1b2a66"/>
  <rect x="404" y="${Y - 4.5}" width="2" height="9" fill="#fff"/>`;

// Until the builds are notarized, macOS refuses the first open and doesn't say where to allow it.
const hint = `<text x="${W / 2}" y="383" text-anchor="middle" font-family="Helvetica Neue" font-size="11.5" fill="#4a5377">Blocked the first time? System Settings › Privacy &amp; Security › Open Anyway</text>`;

const svg = (
  scale,
) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W * scale}" height="${H * scale}" viewBox="0 0 ${W} ${H}">
  <defs><linearGradient id="lead" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#5b86f5"/><stop offset="1" stop-color="#2f47d6"/>
  </linearGradient></defs>
  <rect width="${W}" height="${H}" fill="#fff"/>
  ${dots}
  ${sockets.join("")}
  <g fill="none" stroke-linecap="round">
    <path d="${lead}" stroke="#fff" stroke-width="16"/>
    <path d="${lead}" stroke="#2f47d6" stroke-width="10"/>
    <path d="${lead}" stroke="#5b86f5" stroke-width="5" transform="translate(-1 -1)"/>
  </g>
  ${plug}
  ${hint}
</svg>`;
const dots = print().join("");

const tmp = mkdtempSync(join(tmpdir(), "patchbay-dmg-"));
const pngs = [1, 2].map((scale) => {
  const from = join(tmp, `bg${scale}.svg`),
    to = join(tmp, `bg${scale}.png`);
  writeFileSync(from, svg(scale));
  execFileSync("sips", ["-s", "format", "png", from, "--out", to], { stdio: "ignore" });
  return to;
});
mkdirSync("assets", { recursive: true });
// -cathidpicheck refuses the pair unless the second really is twice the first.
execFileSync("tiffutil", ["-cathidpicheck", ...pngs, "-out", "assets/dmg-background.tiff"]);
console.log("wrote assets/dmg-background.tiff (1x and 2x)");
