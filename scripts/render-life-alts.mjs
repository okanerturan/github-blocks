#!/usr/bin/env node
// One-off renderer: alternative Life rules on a live contribution graph.
// Writes examples/life-alts/*.svg. Not wired into the production gallery.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  cellFrames, commitLife, livingCount, parseLifeRule, stepLife,
} from "../blocks/commit-life.mjs";
import { fetchContributionGrid } from "../lib/contrib.mjs";
import {
  BASE_THEMES, CELL, PITCH, ROWS, RX,
  defenseShell, drawCells, makeDoc,
} from "../lib/engine.mjs";

const USER = "okturan";
const SEED = 1337;
const MAX_STEPS = 80;
const HOLD = 2.2;
const root = dirname(fileURLToPath(import.meta.url));
const outDir = join(root, "..", "examples", "life-alts");

const FATE_TEXT = {
  still: "STILL LIFE",
  extinct: "EXTINCT",
  oscillator: (period) => `PERIOD ${period}`,
  chaos: "CHAOS",
};

function toGrid(contributions) {
  const weeks = [];
  for (let i = 0; i < contributions.length; i += 7) {
    const week = contributions.slice(i, i + 7).map((d) => d.level);
    while (week.length < 7) week.push(0);
    weeks.push(week);
  }
  return weeks;
}

async function loadGrid(user) {
  const errors = [];
  try {
    const grid = await fetchContributionGrid(user);
    if (!grid.length || grid[0].length !== ROWS) throw new Error("malformed grid");
    return { grid, source: "github.com contributions HTML" };
  } catch (err) {
    errors.push(`GitHub HTML: ${err.message}`);
  }
  try {
    const res = await fetch(`https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(user)}?y=last`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data.contributions?.length) throw new Error("empty response");
    const grid = toGrid(data.contributions);
    if (!grid.length || grid[0].length !== ROWS) throw new Error("malformed grid");
    return { grid, source: "github-contributions-api.jogruber.de" };
  } catch (err) {
    errors.push(`jogruber API: ${err.message}`);
  }
  throw new Error(`Could not load ${user}'s contribution graph. ${errors.join(" ")}`);
}

function fateLabel(fate, period) {
  return fate === "oscillator" ? FATE_TEXT.oscillator(period) : FATE_TEXT[fate];
}

function durationFor(animGens) {
  if (animGens <= 0) return { step: 0.32, duration: 8 };
  let step = Math.min(0.72, Math.max(0.26, 11 / animGens));
  let duration = Math.ceil(animGens * step + HOLD);
  if (duration < 8) {
    step = (8 - HOLD) / animGens;
    duration = 8;
  }
  if (duration > 20) {
    step = (20 - HOLD) / animGens;
    duration = 20;
  }
  return { step, duration };
}

function maskFromGrid(grid) {
  return grid.map((col) => {
    let m = 0;
    for (let r = 0; r < ROWS; r++) if (col[r] > 0) m |= 1 << r;
    return m;
  });
}

function stepBrain(firing, refrac) {
  const cols = firing.length;
  const nextF = new Array(cols).fill(0);
  const nextR = new Array(cols).fill(0);
  for (let c = 0; c < cols; c++) {
    const Lf = c ? firing[c - 1] : 0, Mf = firing[c], Rf = c + 1 < cols ? firing[c + 1] : 0;
    for (let r = 0; r < ROWS; r++) {
      const bit = 1 << r;
      if (Mf & bit) { nextR[c] |= bit; continue; }
      if (refrac[c] & bit) continue;
      let n = 0;
      for (let dr = -1; dr <= 1; dr++) {
        const rr = r + dr;
        if (rr < 0 || rr >= ROWS) continue;
        const b = 1 << rr;
        if (dr !== 0 && (Mf & b)) n++;
        if (Lf & b) n++;
        if (Rf & b) n++;
      }
      if (n === 2) nextF[c] |= bit;
    }
  }
  return [nextF, nextR];
}

function simulateBrain(grid) {
  let firing = maskFromGrid(grid);
  let refrac = firing.map(() => 0);
  const seen = new Map();
  const hist = [];
  let fate = "chaos", period = 0;
  for (let g = 0; ; g++) {
    const key = `${firing.join(",")}|${refrac.join(",")}`;
    if (seen.has(key)) {
      period = g - seen.get(key);
      const live = livingCount(firing) + livingCount(refrac);
      fate = live === 0 ? "extinct" : period === 1 ? "still" : "oscillator";
      if (fate === "oscillator") {
        const cycle = hist.slice(seen.get(key));
        hist.push(...cycle, ...cycle);
      }
      break;
    }
    seen.set(key, g);
    hist.push({ firing, refrac });
    if (livingCount(firing) === 0 && livingCount(refrac) === 0) {
      fate = "extinct"; period = 1; break;
    }
    if (g >= MAX_STEPS) break;
    [firing, refrac] = stepBrain(firing, refrac);
  }
  return { hist, fate, period };
}

function simulateAge(grid) {
  const { birth, survive } = parseLifeRule("B3/S23");
  let alive = maskFromGrid(grid);
  let age = grid.map((col) => col.map((v) => (v > 0 ? v : 0)));
  const seen = new Map();
  const hist = [];
  let fate = "chaos", period = 0;
  for (let g = 0; ; g++) {
    const key = alive.join(",");
    if (seen.has(key)) {
      period = g - seen.get(key);
      fate = livingCount(alive) === 0 ? "extinct" : period === 1 ? "still" : "oscillator";
      if (fate === "oscillator") {
        const cycle = hist.slice(seen.get(key));
        hist.push(...cycle, ...cycle);
      }
      break;
    }
    seen.set(key, g);
    hist.push(age);
    if (livingCount(alive) === 0) { fate = "extinct"; period = 1; break; }
    if (g >= MAX_STEPS) break;
    const nextAlive = stepLife(alive, birth, survive, false);
    const nextAge = age.map((col, c) => col.map((was, r) => {
      if (!(nextAlive[c] & (1 << r))) return 0;
      return was > 0 ? Math.min(4, was + 1) : 1;
    }));
    alive = nextAlive;
    age = nextAge;
  }
  return { hist, fate, period, startLiving: livingCount(maskFromGrid(grid)), living: hist[hist.length - 1].reduce((n, col) => n + col.filter((v) => v > 0).length, 0) };
}

function ghostFrames(lvls, pal, flash, step) {
  let pops = false;
  for (let g = 1; g < lvls.length; g++) if (lvls[g - 1] === 0 && lvls[g] > 0) pops = true;
  const st = (lvl, sc, fill) => {
    if (lvl === 0) return `fill:${pal[0]};opacity:0;transform:scale(1)`;
    const color = fill || pal[lvl];
    return pops
      ? `fill:${color};opacity:1;transform:scale(${sc})`
      : `fill:${color};opacity:1`;
  };
  const frames = [["0", st(lvls[0], 1)]];
  for (let g = 1; g < lvls.length; g++) {
    if (lvls[g] === lvls[g - 1]) continue;
    const t = g * step, prev = lvls[g - 1], next = lvls[g];
    frames.push([t - 0.01, st(prev, 1)]);
    if (prev === 0 && next > 0) {
      frames.push([t, st(next, 0.42)]);
      frames.push([t + 0.11, st(next, 1.16, flash)]);
      frames.push([t + 0.22, st(next, 1)]);
    } else {
      frames.push([t + 0.18, st(next, 1)]);
    }
  }
  frames.push(["100", st(lvls[lvls.length - 1], 1)]);
  return frames;
}

function renderBrain(grid) {
  const th = BASE_THEMES.dark;
  const { hist, fate, period } = simulateBrain(grid);
  const animGens = hist.length - 1;
  const gens = fate === "oscillator" ? animGens - period * 2 : animGens;
  const startF = livingCount(hist[0].firing);
  const living = livingCount(hist[hist.length - 1].firing);
  const { step, duration } = durationFor(animGens);
  const pal = th.pal;
  const flash = pal[4];
  const cols = grid.length;
  const series = Array.from({ length: cols }, () => Array.from({ length: ROWS }, () => []));
  for (const { firing, refrac } of hist) {
    for (let c = 0; c < cols; c++) for (let r = 0; r < ROWS; r++) {
      const bit = 1 << r;
      series[c][r].push(firing[c] & bit ? 4 : refrac[c] & bit ? 1 : 0);
    }
  }
  const doc = makeDoc(duration);
  drawCells(doc, grid, pal, (c, r) => {
    const lvls = series[c][r];
    if (lvls.every((v) => v === lvls[0])) return null;
    return doc.anim(cellFrames(lvls, pal, flash, step), "transform-origin:center");
  });
  const fateText = fateLabel(fate, period);
  const stats = { gens, living, startLiving: startF, fate, period, duration, firing: living, refractory: livingCount(hist[hist.length - 1].refrac) };
  return {
    svg: defenseShell({
      doc, theme: th, cols, width: 896,
      title: "BRIAN'S BRAIN",
      subtitle: `GEN 0→${gens} · ${living} FIRING · ${fateText}`,
      ariaLabel: `Brian's Brain on a GitHub contribution graph: ${startF} commit days start firing, ${gens} generations later ${living} cells fire (${fateText.toLowerCase()})`,
    }),
    stats,
  };
}

function renderAge(grid) {
  const th = BASE_THEMES.dark;
  const pal = th.pal;
  const flash = pal[4];
  const { hist, fate, period, startLiving, living } = simulateAge(grid);
  const animGens = hist.length - 1;
  const gens = fate === "oscillator" ? animGens - period * 2 : animGens;
  const { step, duration } = durationFor(animGens);
  const cols = grid.length;
  const series = Array.from({ length: cols }, () => Array.from({ length: ROWS }, () => []));
  for (const age of hist) {
    for (let c = 0; c < cols; c++) for (let r = 0; r < ROWS; r++) series[c][r].push(age[c][r]);
  }
  const doc = makeDoc(duration);
  drawCells(doc, grid.map((col) => col.map(() => 0)), pal);
  for (let c = 0; c < cols; c++) for (let r = 0; r < ROWS; r++) {
    if (grid[c][r] <= 0) continue;
    doc.el("rect", {
      x: c * PITCH, y: r * PITCH, width: CELL, height: CELL, rx: RX,
      fill: pal[grid[c][r]], opacity: "0.5",
    });
  }
  for (let c = 0; c < cols; c++) for (let r = 0; r < ROWS; r++) {
    const lvls = series[c][r];
    if (lvls.every((v) => v === 0)) continue;
    doc.el("rect", {
      x: c * PITCH, y: r * PITCH, width: CELL, height: CELL, rx: RX,
      fill: pal[lvls[0] || 1],
    }, doc.anim(ghostFrames(lvls, pal, flash, step), "transform-origin:center;opacity:0"));
  }
  const fateText = fateLabel(fate, period);
  return {
    svg: defenseShell({
      doc, theme: th, cols, width: 896,
      title: "GHOST LIFE",
      subtitle: `B3/S23 · GEN 0→${gens} · ${living} LIVE · ${fateText}`,
      ariaLabel: `Classic Game of Life over a dim underlay of the original contribution graph: ${startLiving} commit days start alive, cells tint by age, ${gens} generations later ${living} cells remain (${fateText.toLowerCase()})`,
    }),
    stats: { gens, living, startLiving, fate, period, duration },
  };
}

const LIFE = [
  { file: "okturan-classic.svg", title: "CLASSIC B3/S23", rule: "B3/S23" },
  { file: "okturan-highlife.svg", title: "HIGHLIFE B36/S23", rule: "B36/S23" },
  { file: "okturan-maze.svg", title: "MAZE B3/S12345", rule: "B3/S12345" },
  { file: "okturan-agar.svg", title: "WITHOUT DEATH", rule: "B3/S012345678", note: "B3/S012345678" },
];

const { grid, source } = await loadGrid(USER);
mkdirSync(outDir, { recursive: true });

const startLive = grid.flat().filter((v) => v > 0).length;
console.log(`Loaded ${USER}: ${source}`);
console.log(`${grid.length} weeks × ${ROWS} days, ${startLive} commit days alive\n`);

const results = [];

for (const spec of LIFE) {
  let stats;
  const svg = commitLife(grid, {
    seed: SEED,
    theme: "dark",
    title: spec.title,
    width: 896,
    rule: spec.rule,
    maxSteps: MAX_STEPS,
    hold: HOLD,
    replayOscillator: true,
    fitDuration: true,
    note: spec.note,
    onStats: (value) => { stats = value; },
  });
  writeFileSync(join(outDir, spec.file), svg);
  results.push({ file: spec.file, rule: spec.rule, svg, stats });
}

{
  const { svg, stats } = renderBrain(grid);
  writeFileSync(join(outDir, "okturan-brain.svg"), svg);
  results.push({ file: "okturan-brain.svg", rule: "Brian's Brain", svg, stats });
}
{
  const { svg, stats } = renderAge(grid);
  writeFileSync(join(outDir, "okturan-age.svg"), svg);
  results.push({ file: "okturan-age.svg", rule: "B3/S23 age/ghost", svg, stats });
}

for (const row of results) {
  const kb = (row.svg.length / 1024).toFixed(1);
  const { gens, living, startLiving, fate, period, duration } = row.stats;
  const fateText = fateLabel(fate, period);
  const js = /<script\b|javascript:/i.test(row.svg);
  const motion = /prefers-reduced-motion/.test(row.svg);
  console.log(
    `${row.file.padEnd(24)} ${kb.padStart(7)} KB  ${row.rule.padEnd(22)}  `
    + `GEN 0→${gens}  ${startLiving}→${living} live  ${fateText}  ${duration}s`
    + `${js ? "  HAS SCRIPT" : ""}${motion ? "" : "  MISSING reduced-motion"}`,
  );
}
