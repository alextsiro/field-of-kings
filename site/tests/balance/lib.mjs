// Shared parts of the balance tools (site/tests/balance/): the nations and fields, reading and writing job and result
// files, and the code run inside the game's own scope that plays one balance battle.
import fs from 'node:fs';

export const NATIONS = ['macedon', 'persia', 'athens', 'india', 'qin', 'sparta', 'rome', 'vikings'];
export const TEAM_MAPS = ['plain', 'river', 'hills'];

// one JSON value per line; blank lines skipped
export function readLines(file) {
  return fs.readFileSync(file, 'utf8').split('\n').filter(s => s.trim()).map(s => JSON.parse(s));
}
export function writeLines(file, rows) {
  const text = rows.map(r => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');
  if (!file || file === '-') process.stdout.write(text); else fs.writeFileSync(file, text);
}

// --name value and --flag arguments
export function args(argv = process.argv.slice(2)) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq > 0) o[a.slice(2, eq)] = a.slice(eq + 1);
    else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) o[a.slice(2)] = argv[++i];
    else o[a.slice(2)] = true;
  }
  return o;
}

// a seed for job i of a list started from seed base (32-bit, never 0)
export const seedOf = (base, i) => ((Math.imul(base | 0, 2654435761) ^ Math.imul(i + 1, 40503)) >>> 0) || 1;

// 95% Wilson interval for a rate of w wins in n battles (draws count as half a win)
export function wilson(w, n, z = 1.96) {
  if (!n) return [0, 0];
  const p = w / n, d = 1 + z * z / n, c = p + z * z / (2 * n), s = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - s) / d, (c + s) / d];
}

// Code run inside the game's scope, after tests/lib/harness.mjs (it uses __slots, __hash and fullSpec from there).
// balanceBattle(job) plays one battle with the computer commanding every army as an unhandicapped 'peer' and returns
// its result. The job:
//   kind 'team' | 'ffa', map, facs [nation per army], teams [0/1 per army] (team only), sw (rematch turn: swaps the
//   ends in team battles, turns the start circle in all against all), x extras bits (default 1: abilities on),
//   obj/clock objectives, max (longest battle time, s), dt (time step),
//   nk { '4' | '6' | '8': { nation: value } }: NK values for this battle only,
//   presetN { '4' | '6' | '8': { nation: { Historical: { type: count } } } }: PRESET_N entries for this battle only,
//   force { nation: '3-1-1-3-1' }: every army of that nation fields exactly these counts, in roster order
//     (validateSpec still applies its budget and unit cap, so the army fielded is the one recorded in comps),
//   full: fill every army to its unit cap (harness fullSpec)
//   lvl 'captain' | 'major' | 'general' (kind 'bots' only, issue 24): team 1 is the computer at that level, owner 'ai'
//     (its level's damage, morale and think, and its budget factor bud in buildArmies); team 0 stays unhandicapped 'peer'
// NK and PRESET_N are put back to the game's own values before every battle, so one job's overrides never reach the next.
export const BALANCE = `
var __NK0 = JSON.stringify(NK), __PN0 = JSON.stringify(PRESET_N);
var __resetBalance = function () {
  const nk = JSON.parse(__NK0), pn = JSON.parse(__PN0);
  for (const k of Object.keys(NK)) delete NK[k];
  Object.assign(NK, nk);
  for (const k of Object.keys(PRESET_N)) delete PRESET_N[k];
  Object.assign(PRESET_N, pn);
};
var compOf = function (fac, c) { return ROSTER[fac].map(e => c[e.type] || 0).join('-'); };
var countsOf = function (fac, s) {
  const v = String(s).split('-').map(Number), c = {};
  if (v.length !== ROSTER[fac].length || v.some(n => !(n >= 0))) throw new Error('force ' + fac + ': give ' + ROSTER[fac].length + ' counts in roster order (' + ROSTER[fac].map(e => e.type).join(', ') + ')');
  ROSTER[fac].forEach((e, i) => c[e.type] = v[i]);
  return c;
};
// issue 126: a Classic battle as the menu's solo battle builds it (setFactions, setMap, defaultSpec, startBattle), the
// computer on both sides at job.lvl (default Major: both armies with that level's handicaps, as in the scenarios and the
// #118 round-robin); x extras bits default 0 here (Classic's menu default). facs [south, north]; w 0 = the south ('mac').
var classicBattle = function (job) {
  KIND = 'classic'; LINEUP = null; level = job.lvl || 'major';
  rules = { obj: !!job.obj, clock: job.clock || 12, hc: { mac: 100, per: 100 }, x: job.x == null ? 0 : job.x, fl: 0 };
  setFactions(job.facs[0], job.facs[1]); setMap(job.map);
  const force = job.force || {};
  const specs = ['mac', 'per'].map((p, i) => force[job.facs[i]] ? validateSpec(p, { faction: job.facs[i], f: 'line', c: countsOf(job.facs[i], force[job.facs[i]]) }) : defaultSpec(p, job.facs[i]));
  startBattle('solo', { mac: specs[0], per: specs[1] }, 'mac'); paused = true;
  humanArmies = () => []; mode = 'none'; for (const r of regs) r.morale = r.mmax || r.t.morale;
  const max = job.max || 1200;
  while (!over && time < max) update(job.dt || 1 / 30);
  return { w: over ? winner : -2, t: +time.toFixed(3), lostBy: stats.lost.slice(), men0: ARMIES.map(a => regs.filter(r => r.army === a.id).reduce((s, r) => s + r.n0, 0)),
    comps: specs.map((s, i) => compOf(job.facs[i], s.c)), h: __hash() };
};
var balanceBattle = function (job) {
  __resetBalance();
  for (const k of Object.keys(job.nk || {})) NK[k] = Object.assign(NK[k] || {}, job.nk[k]);
  for (const k of Object.keys(job.presetN || {})) {
    PRESET_N[k] = PRESET_N[k] || {};
    for (const f of Object.keys(job.presetN[k])) PRESET_N[k][f] = Object.assign({}, PRESET_N[k][f] || {}, job.presetN[k][f]);
  }
  if (job.kind === 'classic') return classicBattle(job);
  KIND = job.kind; rules = { obj: !!job.obj, clock: job.clock || 12, hc: { mac: 100, per: 100 }, x: job.x == null ? 1 : job.x };
  const L = { kind: job.kind, map: job.map, sw: job.sw || 0, sl: __slots(job.facs, job.teams) };
  if (job.kind === 'bots') L.sl.forEach(s => { if (s.k === 'a') s.lvl = job.lvl || 'major'; });
  LINEUP = L;
  const A = buildArmies(L, -1);
  for (const a of A) if (!(job.kind === 'bots' && a.team === 1)) a.owner = 'peer';
  const force = job.force || {};
  const specs = A.map(a => force[a.faction] ? validateSpec(a, { faction: a.faction, f: 'line', c: countsOf(a.faction, force[a.faction]) })
    : job.full ? fullSpec(a) : defaultSpec(a));
  setupBattleN(A, specs);
  humanArmies = () => [];
  mode = 'none'; paused = true; started = true; countdown = 0;
  const dt = job.dt || 1 / 30, max = job.max || 1200;
  // men still fighting per army every 5 s of battle time (only read), for the army leading at half time (issue 23)
  // issue 25: c1 = battle time of the first man lost (-1 none), m180 = men still fighting per army at 3:00 (fog lift; null if over)
  const hist = []; let nextS = 0, c1 = -1, m180 = null;
  while (!over && time < max) {
    if (time >= nextS) { hist.push([time, A.map(a => strength(a.id)[0])]); nextS += 5; }
    if (m180 === null && time >= 180) m180 = A.map(a => strength(a.id)[0]);
    update(dt);
    if (c1 < 0 && stats.lost.some(v => v > 0)) c1 = +time.toFixed(3);
  }
  let hs = hist[0];
  for (const h of hist) if (h[0] <= time / 2) hs = h;
  const top = Math.max(...hs[1]), half = hs[1].filter(v => v === top).length === 1 ? hs[1].indexOf(top) : -1;
  const res = { w: over ? winner : -2, half, t: +time.toFixed(3), lostBy: stats.lost.slice(), men0: A.map(a => regs.filter(r => r.army === a.id).reduce((s, r) => s + r.n0, 0)),
    comps: specs.map((s, i) => compOf(A[i].faction, s.c)), h: __hash(), c1, m180 };
  __resetBalance();
  return res;
};
`;
