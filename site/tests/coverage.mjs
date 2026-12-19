// npm run coverage: line coverage of the four parts (game script, relay, stand-in, build), measured while the tests run.
//   npm run coverage -- --quick    the short suites only (about 4 minutes): build-check, unit-build, the unit tests, T1.1 and T1.4/T1.5, the
//                                  seeded scenarios (issue 5), the short
//                                  T2 relay checks, the browser groups solo/input/storage/touch/refresh, menu/muster/orders/endscreen/lesson (issue 6), turned (issue 27), challenges (issue 119), tablet (issue 26) and find (issue 29) in Chromium and
//                                  the online duel and public game (issue 29)
//   npm run coverage               the full form: npm test (all of T1), the unit tests, the scenarios, all of T2 (25 minutes), every e2e group and every
//                                  online game
//   npm run coverage -- --report   no tests: the report again from the last run's raw coverage
//   npm run coverage -- --raise-floor   also raise tests/coverage-floor.json to this run's figures (never lowers one)
// The gate (issue 9): the run exits with code 1 when overall or any of the four parts is under 70%, or when a figure is more than
// one point below the stored floor (tests/coverage-floor.json). With GITHUB_STEP_SUMMARY set (a GitHub Actions job) the table
// and the gate's verdict are also written to the run summary.
// How it is measured:
// - Node tests run with NODE_V8_COVERAGE (V8's own block coverage). The game's script and the stand-in run there through
//   new Function; tests/lib/load.mjs and tests/lib/players.mjs give them a source name (//# sourceURL=...) so V8 reports
//   them by name, and the offset inside V8's wrapper is found from the named functions (tests/lib/cover.mjs).
// - Browser tests run with COVERAGE=1: every Chromium page records Playwright's page.coverage (tests/e2e/lib.mjs).
// - A line counts as covered when any run reached it. The relay (site/worker.js) runs inside wrangler dev's own runtime
//   (workerd), which neither can see, so it counts what tests/unit-relay.mjs reaches by importing it in Node (issue 7).
// Writes site/coverage/summary.json and site/coverage/lcov.info; the test logs go to site/coverage/logs/.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { SITE, ROOT, parts, codeLines, hitLines, alignDelta, functionSpans } from './lib/cover.mjs';

const args = process.argv.slice(2);
const QUICK = args.includes('--quick'), REPORT_ONLY = args.includes('--report'), RAISE = args.includes('--raise-floor');
const MIN = 70, SLACK = 1, FLOOR_FILE = path.join(SITE, 'tests', 'coverage-floor.json');
const OUT = path.join(SITE, 'coverage'), RAW = path.join(OUT, 'raw'), LOGS = path.join(OUT, 'logs');
const NODE_RAW = path.join(RAW, 'node'), BROWSER_RAW = path.join(RAW, 'browser');

const SUITES = QUICK ? [
  ['build-check', ['tests/build-check.mjs']],
  ['unit-build', ['tests/unit-build.mjs']],
  ['unit', ['tests/unit-game.mjs']],
  ['relay unit', ['tests/unit-relay.mjs']],
  ['t1 1.1 1.4', ['tests/t1.mjs', '1.1', '1.4']],
  ['scenarios', ['tests/scenarios.mjs']],
  ['t2 short', ['--no-warnings', 'tests/t2.mjs', '2.1', '2.4', '2.6', '2.7', '2.8', '2.9']],
  ['e2e chromium', ['tests/e2e.mjs', 'solo', 'input', 'storage', 'touch', 'refresh', 'menu', 'muster', 'orders', 'turned', 'endscreen', 'lesson', 'challenges', 'tablet', 'find', 'about', 'aboutpage', '--browsers=chromium']],
  ['online duel', ['tests/online.mjs', 'duel', 'public']],
] : [
  ['build-check', ['tests/build-check.mjs']],
  ['unit-build', ['tests/unit-build.mjs']],
  ['unit', ['tests/unit-game.mjs']],
  ['relay unit', ['tests/unit-relay.mjs']],
  ['t1', ['tests/t1.mjs']],
  ['scenarios', ['tests/scenarios.mjs']],
  ['t2', ['--no-warnings', 'tests/t2.mjs']],
  ['e2e', ['tests/e2e.mjs']],
  ['online', ['tests/online.mjs']],
];

function run(name, argv) {
  return new Promise(resolve => {
    const t0 = Date.now(), log = path.join(LOGS, name.replace(/[^\w.-]+/g, '-') + '.log');
    const out = fs.createWriteStream(log);
    const child = spawn(process.execPath, argv, { cwd: SITE, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NODE_V8_COVERAGE: NODE_RAW, COVERAGE: '1', COVERAGE_DIR: BROWSER_RAW } });
    child.stdout.pipe(out, { end: false }); child.stderr.pipe(out, { end: false });
    child.on('close', code => {
      out.end();
      const s = Math.round((Date.now() - t0) / 1000);
      console.log(`  ${code === 0 ? 'passed' : 'FAILED'}  ${name.padEnd(14)} ${String(s).padStart(4)} s   ${path.relative(SITE, log)}`);
      resolve({ name, cmd: 'node ' + argv.join(' '), code, seconds: s, log: path.relative(SITE, log) });
    });
  });
}

let suites = [], measured = null; // measured: form, commit and date of the run whose raw coverage this is (for --report)
if (!REPORT_ONLY) {
  fs.rmSync(RAW, { recursive: true, force: true });
  fs.mkdirSync(NODE_RAW, { recursive: true }); fs.mkdirSync(BROWSER_RAW, { recursive: true }); fs.mkdirSync(LOGS, { recursive: true });
  console.log(`Coverage, ${QUICK ? 'quick' : 'full'} form: running the tests (output in coverage/logs/)`);
  for (const [name, argv] of SUITES) suites.push(await run(name, argv));
  console.log('');
} else {
  try { const prev = JSON.parse(fs.readFileSync(path.join(OUT, 'summary.json'), 'utf8')); suites = prev.suites || []; measured = prev.measured || prev; } catch { /* none */ }
}

// ---------- join every report ----------
const P = parts();
const hit = Object.fromEntries(P.map(p => [p.id, new Set()]));
const sources = Object.fromEntries(P.map(p => [p.id, { node: 0, browser: 0, unplaced: 0 }]));
let gameFns = null, gameDelta = 0;
for (const f of fs.existsSync(NODE_RAW) ? fs.readdirSync(NODE_RAW) : []) {
  if (!f.endsWith('.json')) continue;
  let j;
  try { j = JSON.parse(fs.readFileSync(path.join(NODE_RAW, f), 'utf8')); } catch { continue; }
  for (const s of j.result || []) {
    const part = P.find(p => p.node(s.url));
    if (!part) continue;
    // the game and the stand-in come through new Function, inside V8's wrapper; files loaded as modules start at 0
    const delta = /^file:/.test(s.url) ? 0 : alignDelta(part.text, s.functions);
    if (delta === null) { sources[part.id].unplaced++; continue; }
    for (const l of hitLines(part.text, s.functions, [[delta, delta + part.text.length, 0]])) hit[part.id].add(l);
    sources[part.id].node++;
    if (part.id === 'game' && (!gameFns || s.functions.length > gameFns.length)) { gameFns = s.functions; gameDelta = delta; }
  }
}
for (const f of fs.existsSync(BROWSER_RAW) ? fs.readdirSync(BROWSER_RAW) : []) {
  let j;
  try { j = JSON.parse(fs.readFileSync(path.join(BROWSER_RAW, f), 'utf8')); } catch { continue; }
  for (const [id, lines] of Object.entries(j)) { if (!hit[id]) continue; for (const l of lines) hit[id].add(l); sources[id].browser++; }
}

// ---------- figures ----------
const pct = (c, n) => n ? Math.round(1000 * c / n) / 10 : 0;
const rows = P.map(p => {
  const code = codeLines(p.text), covered = code.filter(l => hit[p.id].has(l));
  return { id: p.id, part: p.name, file: p.file, lines: code.length, covered: covered.length, percent: pct(covered.length, code.length),
    reports: sources[p.id], code, line0: p.line0 };
});
const total = rows.reduce((t, r) => ({ lines: t.lines + r.lines, covered: t.covered + r.covered }), { lines: 0, covered: 0 });

// the ten largest gaps in the game's script: uncovered lines, each counted in the innermost named function holding it
let gaps = [];
const game = rows.find(r => r.id === 'game'), gamePart = P.find(p => p.id === 'game');
if (gameFns) {
  const spans = functionSpans(gamePart.text, gameFns, gameDelta);
  const tally = new Map();
  for (const l of game.code) {
    let best = null;
    for (const s of spans) if (s.from <= l && l <= s.to && (!best || s.to - s.from < best.to - best.from)) best = s;
    if (!best) continue;
    const k = best.name + '@' + best.from, t = tally.get(k) || { name: best.name, line: best.from + gamePart.line0, code: 0, uncovered: 0 };
    t.code++; if (!hit.game.has(l)) t.uncovered++;
    tally.set(k, t);
  }
  gaps = [...tally.values()].filter(t => t.uncovered).sort((a, b) => b.uncovered - a.uncovered).slice(0, 10)
    .map(t => ({ ...t, neverRan: t.uncovered === t.code }));
}

let commit = '';
try { commit = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim() + (execSync('git status --porcelain', { cwd: ROOT }).toString().trim() ? '-changed' : ''); } catch { /* not a checkout */ }
const summary = {
  date: new Date().toISOString(), commit, form: REPORT_ONLY ? 'report' : QUICK ? 'quick' : 'full', suites,
  parts: Object.fromEntries(rows.map(r => [r.id, { file: r.file, lines: r.lines, covered: r.covered, percent: r.percent, reports: r.reports }])),
  overall: { lines: total.lines, covered: total.covered, percent: pct(total.covered, total.lines) },
  largestGaps: gaps,
};
summary.measured = measured ? { date: measured.date, commit: measured.commit, form: measured.form } : { date: summary.date, commit, form: summary.form };
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));
// lcov, with the lines of the files as they are (the game's script starts inside index.html)
fs.writeFileSync(path.join(OUT, 'lcov.info'), rows.map(r =>
  `TN:\nSF:${path.join(ROOT, r.file)}\n` + r.code.map(l => `DA:${l + r.line0},${hit[r.id].has(l) ? 1 : 0}`).join('\n') +
  `\nLF:${r.lines}\nLH:${r.covered}\nend_of_record\n`).join(''));

console.log('Part          Lines  Covered  Percent   (reports: Node / browser)');
for (const r of rows) console.log(`${r.part.padEnd(12)} ${String(r.lines).padStart(6)} ${String(r.covered).padStart(8)} ${(r.percent.toFixed(1) + '%').padStart(8)}   (${r.reports.node} / ${r.reports.browser}${r.reports.unplaced ? ', ' + r.reports.unplaced + ' not placed' : ''})`);
console.log(`${'Overall'.padEnd(12)} ${String(total.lines).padStart(6)} ${String(total.covered).padStart(8)} ${(summary.overall.percent.toFixed(1) + '%').padStart(8)}`);
if (gaps.length) {
  console.log('\nLargest gaps in the game script (uncovered lines with code, by function):');
  for (const g of gaps) console.log(`  ${String(g.uncovered).padStart(4)} of ${String(g.code).padEnd(4)} ${g.name} (index.html line ${g.line})${g.neverRan ? ', never ran' : ''}`);
}
// every browser page runs both the stand-in and the game's script, so their counts must match; fewer for the game means
// some pages ran another copy of the game (for instance a page served by another checkout's relay) and were not counted
const gb = rows.find(r => r.id === 'game').reports.browser, sb = rows.find(r => r.id === 'shim').reports.browser;
if (gb !== sb) console.log(`\nWARNING: browser reports differ (game ${gb}, stand-in ${sb}): some pages did not run this checkout's game.`);
const failed = suites.filter(s => s.code !== 0);
if (failed.length) console.log(`\nSuites with failed checks (their coverage still counts; see the logs): ${failed.map(s => s.name).join(', ')}`);
console.log(`\nWritten: coverage/summary.json, coverage/lcov.info`);

// ---------- the gate (issue 9) ----------
let floor = null;
try { floor = JSON.parse(fs.readFileSync(FLOOR_FILE, 'utf8')); } catch { console.log(`\nNo floor in ${path.relative(SITE, FLOOR_FILE)}: only the ${MIN}% rule is checked.`); }
const figures = [...rows.map(r => [r.id, r.part, r.percent]), ['overall', 'Overall', summary.overall.percent]];
const problems = [];
for (const [id, name, p] of figures) {
  if (p < MIN) problems.push(`${name} ${p.toFixed(1)}% is under ${MIN}%`);
  const f = floor && (id === 'overall' ? floor.overall : floor.parts && floor.parts[id]);
  if (typeof f === 'number' && p < f - SLACK) problems.push(`${name} ${p.toFixed(1)}% is more than ${SLACK} point below its floor ${f.toFixed(1)}%`);
}
const verdict = problems.length ? `Coverage gate FAILED:\n${problems.map(x => '  - ' + x).join('\n')}`
  : `Coverage gate passed: overall and every part at ${MIN}% or more, none more than ${SLACK} point below ${floor ? 'the floor' : 'the rule'}.`;
console.log('\n' + verdict);
if (RAISE && !problems.length) {
  const next = { note: 'Coverage floor (issue 9): npm run coverage fails when a figure is more than one point below these. Raise with npm run coverage -- --quick --raise-floor when coverage rises; never lower by hand.',
    date: summary.measured.date.slice(0, 10), commit: summary.measured.commit, form: summary.measured.form, parts: {}, overall: 0 };
  for (const [id, , p] of figures) {
    const old = floor ? (id === 'overall' ? floor.overall : floor.parts && floor.parts[id]) : undefined;
    const v = typeof old === 'number' ? Math.max(old, p) : p;
    if (id === 'overall') next.overall = v; else next.parts[id] = v;
  }
  fs.writeFileSync(FLOOR_FILE, JSON.stringify(next, null, 1) + '\n');
  console.log(`Floor written: ${path.relative(SITE, FLOOR_FILE)}`);
}
if (process.env.GITHUB_STEP_SUMMARY) {
  const md = ['## Coverage (' + summary.measured.form + ' form, ' + summary.measured.commit + ')', '', '| Part | Lines | Covered | Percent | Floor |', '|---|---:|---:|---:|---:|',
    ...rows.map(r => `| ${r.part} | ${r.lines} | ${r.covered} | ${r.percent.toFixed(1)}% | ${floor && floor.parts && typeof floor.parts[r.id] === 'number' ? floor.parts[r.id].toFixed(1) + '%' : ''} |`),
    `| **Overall** | ${total.lines} | ${total.covered} | **${summary.overall.percent.toFixed(1)}%** | ${floor && typeof floor.overall === 'number' ? floor.overall.toFixed(1) + '%' : ''} |`,
    '', problems.length ? '**Gate failed:**\n\n' + problems.map(x => '- ' + x).join('\n') : '**Gate passed.**',
    failed.length ? `\nSuites with failed checks: ${failed.map(s => s.name).join(', ')}` : '', ''].join('\n');
  try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n'); } catch (e) { console.log('Could not write the run summary: ' + e.message); }
}
if (problems.length) process.exitCode = 1;
