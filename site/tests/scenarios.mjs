// npm run test:scenarios (issue 5): seeded computer-only battles that walk through every mode and every extra, each with a
// stored result in tests/scenarios.json. T1.1 guards Classic against classic.html; these guard the new modes (and Classic's
// objectives, stratagems and extras) against unintended change.
//   node tests/scenarios.mjs            run every battle, compare with scenarios.json, fail on any difference
//   node tests/scenarios.mjs --update   rewrite scenarios.json from this run. Only right when the change was MEANT to alter
//                                       battles; the pull request must then say so and why.
//   node tests/scenarios.mjs --workers=N   worker threads (default: cores - 1, at most 4)
//   node tests/scenarios.mjs name ...   only the battles named (no update allowed then)
// Every battle also checks general truths: it ends; no unit leaves the field (a unit still fighting stays inside it, a
// routing one is gone once 150 beyond the edge); no number is NaN; losses never exceed the men an army had and equal
// the men its units lost; checkEnd's winner is a team that exists (or -1, a draw on points); and each battle reaches what
// it is there for (a flank march arrives, an ability is used, the flood ends it, ...).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STORE = path.join(HERE, 'scenarios.json');

// x: extras bits (1 abilities and rally, 2 fog of war, 4 limited arrows); fl: flood (3 = Fast); st: stratagems by army index
// need: what the battle must reach (checked from its counters)
export const SCENARIOS = [
  { name: 'classic-plain-obj-flank', kind: 'classic', map: 'plain', facs: ['macedon', 'persia'], lvl: 'major', obj: 1, clock: 8, x: 0,
    st: { 0: { k: 'flank', s: 'r' } }, seed: 101, need: ['obj', 'flankIn'] },
  { name: 'classic-river-obj-stakes-vet', kind: 'classic', map: 'river', facs: ['persia', 'sparta'], lvl: 'general', obj: 1, clock: 8, x: 0,
    st: { 0: { k: 'vet' }, 1: { k: 'stakes' } }, seed: 102, need: ['obj', 'vet', 'stakes'] },
  { name: 'classic-hills-obj-fwd-abilities', kind: 'classic', map: 'hills', facs: ['india', 'qin'], lvl: 'captain', obj: 1, clock: 8, x: 1,
    st: { 0: { k: 'fwd' } }, seed: 103, need: ['obj', 'fwd', 'ability'] },
  { name: 'classic-plain-arrows', kind: 'classic', map: 'plain', facs: ['persia', 'athens'], lvl: 'major', x: 4, seed: 104, need: ['outOfArrows'] },
  { name: 'team-2v2-plain-abilities', kind: 'team', map: 'plain', facs: ['rome', 'vikings', 'macedon', 'athens'], teams: [0, 0, 1, 1], x: 1,
    seed: 105, need: ['ability', 'rally'] },
  { name: 'team-3v3-river-arrows', kind: 'team', map: 'river', facs: ['athens', 'india', 'qin', 'sparta', 'rome', 'vikings'], teams: [0, 0, 0, 1, 1, 1],
    x: 5, seed: 106, need: ['ability', 'outOfArrows'] },
  { name: 'team-2v2-hills-fog', kind: 'team', map: 'hills', facs: ['qin', 'persia', 'sparta', 'india'], teams: [0, 0, 1, 1], x: 3,
    seed: 202, need: ['fog', 'fogLifted'] },
  { name: 'team-2v2-river-stratagems', kind: 'team', map: 'river', facs: ['macedon', 'sparta', 'persia', 'vikings'], teams: [0, 0, 1, 1], x: 1,
    st: { 0: { k: 'flank', s: 'l' }, 1: { k: 'stakes' }, 2: { k: 'fwd' }, 3: { k: 'vet' } }, seed: 108, need: ['flankIn', 'stakes', 'fwd', 'vet'] },
  { name: 'team-2v2-plain-concede', kind: 'team', map: 'plain', facs: ['athens', 'qin', 'rome', 'india'], teams: [0, 0, 1, 1], x: 1,
    concede: { army: 0, at: 60 }, seed: 109, need: ['conceded'] },
  { name: 'bots-captain-hills', kind: 'bots', map: 'hills', facs: ['macedon', 'macedon', 'persia', 'persia'], teams: [0, 0, 1, 1], lvl: 'captain',
    x: 1, obj: 1, clock: 12, seed: 110, need: ['obj'] },
  { name: 'bots-general-plain', kind: 'bots', map: 'plain', facs: ['vikings', 'vikings', 'rome', 'rome'], teams: [0, 0, 1, 1], lvl: 'general',
    x: 1, seed: 111 },
  { name: 'ffa-4-crossroads', kind: 'ffa', map: 'crossroads', facs: ['india', 'rome', 'qin', 'vikings'], x: 1, seed: 112, need: ['armyOut'] },
  { name: 'ffa-7-crossroads-fog', kind: 'ffa', map: 'crossroads', facs: ['macedon', 'persia', 'athens', 'india', 'qin', 'sparta', 'rome'],
    x: 3, seed: 113, need: ['fog', 'fogLifted', 'armyOut'] },
  { name: 'ffa-6-crossroads-fast-flood', kind: 'ffa', map: 'crossroads', facs: ['vikings', 'athens', 'persia', 'sparta', 'macedon', 'india'],
    x: 1, fl: 3, seed: 114, need: ['drowned', 'armyOut'] },
  // issue 55: in this battle a Persian chariot that was not routing drove off the north edge (y -127) at 44-47 s
  { name: 'ffa-6-crossroads-fast-flood-edge', kind: 'ffa', map: 'crossroads', facs: ['vikings', 'athens', 'persia', 'sparta', 'macedon', 'india'],
    x: 1, fl: 3, seed: 302, need: ['armyOut'] },
  // computer battles end before a Fast flood closes (8:00), so here two idle armies stand on the last dry ground
  { name: 'team-1v1-plain-flood-ends-it', kind: 'team', map: 'plain', facs: ['vikings', 'persia'], teams: [0, 1], x: 0, fl: 3, stand: 1,
    seed: 115, need: ['byFlood', 'drowned'] },
  // issue 22 (D7): army 0 sends a quick message at 'at' s; its computer ally (army 1) answers for 30 s, then plays on.
  // ping.m: 0 "Attack here" (at the enemy team's centre), 1 "Help me" (the middle of army 0), 2 "Hold" (the ally's centre)
  { name: 'ping-2v2-attack-fog', kind: 'team', map: 'plain', facs: ['macedon', 'persia', 'rome', 'qin'], teams: [0, 0, 1, 1], ai: 1, x: 3,
    ping: { m: 0, at: 25 }, seed: 116, need: ['ping'] },
  { name: 'ping-2v2-help', kind: 'team', map: 'hills', facs: ['athens', 'vikings', 'india', 'sparta'], teams: [0, 0, 1, 1], ai: 1, x: 1,
    ping: { m: 1, at: 15 }, seed: 117, need: ['ping'] },
  { name: 'ping-2v2-hold', kind: 'team', map: 'river', facs: ['sparta', 'rome', 'persia', 'athens'], teams: [0, 0, 1, 1], ai: 1, x: 1,
    ping: { m: 2, at: 16 }, seed: 118, need: ['ping'] },
  // issue 20 (D5): all against all with objectives off still ends by the battle clock; a waiting army does not win
  ...[...Array(20)].map((_, i) => {
    const N = ['macedon', 'persia', 'athens', 'india', 'qin', 'sparta', 'rome', 'vikings'], n = 3 + i % 4;
    return { name: 'ffa-clock-' + String(i + 1).padStart(2, '0'), kind: 'ffa', map: 'crossroads', facs: [...Array(n)].map((_, k) => N[(i * 3 + k) % 8]),
      x: i % 3 ? 1 : 3, clock: 8, seed: 300 + i };
  }),
  // one army is a person who gives no orders: its men stand where they were drawn up (they still fight back if struck)
  { name: 'ffa-6-idle-army', kind: 'ffa', map: 'crossroads', facs: ['athens', 'rome', 'persia', 'qin', 'sparta', 'india'], x: 3, clock: 8, idle: 0,
    seed: 401, need: ['idleLost'] },
  // issue 119: each challenge as the menu builds it, for the nation facs[0], once won and once lost (idle: 0, the player's
  // army holds where it was drawn up)
  { name: 'chal-hill-won', chal: 'hill', kind: 'team', facs: ['macedon'], seed: 501, need: ['chalWon', 'obj'] },
  { name: 'chal-hill-lost', chal: 'hill', kind: 'team', facs: ['macedon'], idle: 0, seed: 501, need: ['chalLost'] },
  { name: 'chal-water-won', chal: 'water', kind: 'team', facs: ['persia'], seed: 502, need: ['chalWon'] },
  { name: 'chal-water-lost', chal: 'water', kind: 'team', facs: ['macedon'], seed: 502, need: ['chalLost'] },
  { name: 'chal-few-won', chal: 'few', kind: 'team', facs: ['persia'], seed: 503, need: ['chalWon'] },
  { name: 'chal-few-lost', chal: 'few', kind: 'team', facs: ['macedon'], seed: 503, need: ['chalLost'] },
  // the goals themselves: every army holds where drawn up (hold), so the hill is decided at 6:00 by who holds the standard
  // (back: the player's army stands south of it and never takes it) and Before the water by the flood's end (stand)
  { name: 'chal-hill-won-at-clock', chal: 'hill', kind: 'team', facs: ['macedon'], hold: [0, 1, 2, 3], seed: 504, need: ['chalWon', 'chalAtClock'] },
  { name: 'chal-hill-lost-at-clock', chal: 'hill', kind: 'team', facs: ['macedon'], hold: [0, 1, 2, 3], back: 1, seed: 504, need: ['chalLost', 'chalAtClock'] },
  { name: 'chal-water-won-at-flood', chal: 'water', kind: 'team', facs: ['persia'], hold: [0, 1, 2, 3], stand: 1, seed: 505, need: ['chalWon', 'chalAtFlood'] },
  { name: 'chal-water-lost-at-flood', chal: 'water', kind: 'team', facs: ['macedon'], hold: [0, 1, 2, 3], stand: 1, seed: 505, need: ['chalLost', 'chalAtFlood'] },
  // issue 118: the Woods battlefield (forest slows, hides, breaks charges and pike walls; the computer's horse goes round)
  { name: 'classic-woods', kind: 'classic', map: 'woods', facs: ['macedon', 'persia'], lvl: 'major', x: 0, seed: 501 },
  { name: 'team-2v2-woods-fog', kind: 'team', map: 'woods', facs: ['sparta', 'india', 'rome', 'qin'], teams: [0, 0, 1, 1], x: 3, seed: 502, need: ['fog'] },
  { name: 'ffa-4-woods', kind: 'ffa', map: 'woods', facs: ['athens', 'vikings', 'persia', 'macedon'], x: 1, clock: 8, seed: 503, need: ['armyOut'] },
];

// code run inside the game's scope (after tests/lib/harness.mjs): set up, run and check one scenario
const SC = String.raw`
var __cnt;
(function () {
  // count what the battle reaches, without changing it: each wrapper calls the game's own function unchanged
  const _ab = useAbility, _rally = tryRally, _flank = flankArrive, _kill = killOne, _drown = floodDrown;
  useAbility = function (r) { const ok = _ab(r); if (ok) __cnt.ability++; return ok; };
  tryRally = function (r) { const f = r.flee; _rally(r); if (f && !r.flee) __cnt.rally++; };
  flankArrive = function (r) { __cnt.flankIn++; return _flank(r); };
  floodDrown = function (live, dt) { __cnt.inFlood = true; _drown(live, dt); __cnt.inFlood = false; };
  killOne = function (B, by) { if (__cnt.inFlood) __cnt.drowned++; return _kill(B, by); };
})();
var __round = v => Math.round(v * 1000) / 1000;
var __bad = [];
var __truths = function (W, H) {
  for (const r of regs) {
    for (const k of ['x', 'y', 'n', 'n0', 'morale', 'facing', 'dmg', 'fatigue', 'tx', 'ty'])
      if (r[k] !== undefined && r[k] !== null && typeof r[k] === 'number' && !Number.isFinite(r[k])) __bad.push('unit ' + r.id + ' ' + k + ' is ' + r[k] + ' at ' + time.toFixed(1));
    if (r.n < 0 || r.n > r.n0) __bad.push('unit ' + r.id + ' has ' + r.n + ' of ' + r.n0 + ' men');
    if (!r.alive || r.wait) continue;
    const m = r.flee ? 150 : 0;
    if (r.x < -m || r.x > W + m || r.y < -m || r.y > H + m) __bad.push('unit ' + r.id + (r.flee ? ' (routing)' : '') + ' at ' + r.x.toFixed(0) + ',' + r.y.toFixed(0) + ' is off the field at ' + time.toFixed(1));
  }
  if (!Number.isFinite(time)) __bad.push('time is ' + time);
};
// issue 22: send the scenario's quick message, then watch the ally's answer every second (__pingCheck) and once it is over
var __pg = null;
var __pingSend = function (s) {
  const P = s.ping, by = 0, S = ARMIES[by], men = f => regs.filter(r => r.alive && !r.flee && !r.wait && f(r));
  const mid = l => [l.reduce((t, r) => t + r.x, 0) / l.length, l.reduce((t, r) => t + r.y, 0) / l.length];
  const [x, y] = mid(P.m === 0 ? men(r => r.team !== S.team) : P.m === 1 ? men(r => r.army === by) : men(r => r.team === S.team && r.army !== by));
  const ans = allyPing(by, P.m, x, y), units = regs.filter(r => r.ping);
  __pg = { m: P.m, t0: time, x, y, ans, ids: units.map(r => r.id), d0: units.map(r => Math.hypot(r.x - x, r.y - y)), at0: units.map(r => [r.x, r.y]),
    closer: 0, shift: 0, fogBad: 0, back: false };
  const ally = r => ARMIES[r.army].team === S.team && r.army !== by && ARMIES[r.army].owner === 'ai';
  if (JSON.stringify(ans) !== '[1]') __bad.push('ping: answered by armies ' + JSON.stringify(ans) + ', expected [1]');
  if (units.some(r => !ally(r) || r.hero || (obj && r.id === ARMIES[r.army].guard))) __bad.push('ping: a unit that is not a free unit of the ally answered');
  if (P.m === 0 && units.length !== 2) __bad.push('ping: Attack here sent ' + units.length + ' units, expected 2');
  if (P.m === 1 && (units.length !== 1 || !(units[0].t.cav || units[0].role === 'reserve'))) __bad.push('ping: Help me sent ' + units.map(r => r.t.name + '/' + r.role).join(', ') + ', expected one cavalry or reserve unit');
  if (P.m === 2) {
    const near = regs.filter(r => ally(r) && r.alive && !r.flee && !r.wait && !r.hero && Math.hypot(r.x - x, r.y - y) < 400);
    if (!units.length || units.length !== near.length || units.some(r => !r.hold || Math.hypot(r.x - x, r.y - y) >= 400)) __bad.push('ping: Hold reached ' + units.length + ' of the ' + near.length + ' units within 400');
  }
};
var __pingCheck = function () {
  const P = __pg; if (!P) return;
  const us = P.ids.map(id => byId.get(id));
  for (const r of us) if (r.ping && r.target && !sees(r.team, r.target)) P.fogBad++;   // fog: never a target the team cannot see
  if (P.m === 2) us.forEach((r, i) => { if (r.ping && r.alive && !r.flee && !r.engaged.length) P.shift = Math.max(P.shift, Math.round(Math.hypot(r.x - P.at0[i][0], r.y - P.at0[i][1]))); });
  if (Math.abs(time - P.t0 - 12) < 0.5) P.closer = us.filter((r, i) => r.alive && (r.engaged.length || (r.target && Math.hypot(r.target.x - P.x, r.target.y - P.y) < 300) || Math.hypot(r.x - P.x, r.y - P.y) < P.d0[i] - 100)).length;
  if (time > P.t0 + PING_S + 2 && !P.done) { P.done = true; P.back = us.every(r => !r.ping && !(P.m === 2 && r.hold)); }
};
var __pingEnd = function () {
  const P = __pg; if (!P) return;
  if (P.fogBad) __bad.push('ping: ' + P.fogBad + ' times a target the team could not see');
  if (P.m !== 2 && P.closer !== P.ids.length) __bad.push('ping: after 12 s only ' + P.closer + ' of ' + P.ids.length + ' units were on their way or fighting at the point');
  if (P.m === 2 && P.shift > 60) __bad.push('ping: a holding unit moved ' + P.shift + ' while not fighting');
  if (P.done && !P.back) __bad.push('ping: units still answering 32 s after the message');
  if (!P.done) __bad.push('ping: the battle ended before the 30 s were up');
  return { ans: P.ans, units: P.ids, closer: P.closer, shift: P.shift, back: P.back };
};
var runScenario = function (s) {
  __pg = null;
  __cnt = { ability: 0, rally: 0, flankIn: 0, drowned: 0, inFlood: false };
  __bad = [];
  const rl = { obj: !!s.obj, clock: s.clock || 12, hc: { mac: 100, per: 100 }, x: s.x || 0, fl: s.fl || 0 };
  const withSt = (side, spec, i) => s.st && s.st[i] ? validateSpec(side, { ...spec, st: { u: 0, ...s.st[i] } }) : spec;
  let specs;
  if (s.kind === 'classic') {
    KIND = 'classic'; LINEUP = null; rules = rl; level = s.lvl || 'major';
    setFactions(s.facs[0], s.facs[1]); setMap(s.map);
    specs = [withSt('mac', defaultSpec('mac', s.facs[0]), 0), withSt('per', defaultSpec('per', s.facs[1]), 1)];
    startBattle('solo', { mac: specs[0], per: specs[1] }, 'mac'); paused = true;
    humanArmies = () => []; mode = 'none'; for (const r of regs) r.morale = r.mmax || r.t.morale;
  } else if (s.chal) {
    // issue 119: a challenge as the menu sets it up; the player's army is a stand-in commanded by the computer (no handicap),
    // or with idle: 0 a person who holds where drawn up (still fighting back if struck)
    const [A, sp] = chalSetup(s.chal, s.facs[0]);
    specs = sp; Object.assign(rl, rules);
    // stand: as above, every army a line on its zone's inner edge, held there (the flood decides); back: the player's army
    // drawn up in rows 200 or more south of the hill's standard, held there (it never holds the hill)
    if (s.stand) specs = A.map((a, i) => {
      const n = specUnits(a, specs[i]) + 1, inner = a.zone.y0 > WORLD.h / 2 ? a.zone.y0 + 20 : a.zone.y1 - 20, mid = (a.zone.x0 + a.zone.x1) / 2;
      const pos = []; for (let k = 0; k < n; k++) pos.push([Math.round(mid + (k - (n - 1) / 2) * 110), inner]);
      return validateSpec(a, { ...specs[i], f: 'custom', pos });
    });
    if (s.back) { const a = A[0], n = specUnits(a, specs[0]) + 1, pos = []; for (let k = 0; k < n; k++) pos.push([a.zone.cx + ((k % 8) - 3.5) * 60, a.zone.cy + 200 + Math.floor(k / 8) * 25]); specs[0] = validateSpec(a, { ...specs[0], f: 'custom', pos }); }
    setupBattleN(A, specs); chal = { k: s.chal };
    if (s.lvl) for (const B of ARMIES) if (B.team !== myTeam()) B.level = s.lvl;   // the enemy armies at the scenario's level
    for (const r of regs) if (ARMIES[r.army].owner === 'ai') r.morale *= aiLevel(r.army).morale;
    humanArmies = s.hold ? () => s.hold : s.idle !== undefined ? () => [s.idle] : () => []; mode = 'none'; paused = true; started = true; countdown = 0;
  } else {
    KIND = s.kind; rules = rl;
    // the people's places are unhandicapped stand-ins commanded by the computer ('p'); in Friends vs computer the computer's
    // own armies ('a') play at the scenario's level, with its handicaps; ai: every army is the computer's
    const kinds = s.facs.map((f, i) => s.ai || s.kind === 'bots' && s.teams[i] === 1 ? ['a', 0] : ['p', 'p' + i]);
    const sl = __slots(s.facs, s.teams, kinds);
    for (const x of sl) if (x.k === 'a') x.lvl = s.lvl || 'major';
    LINEUP = { kind: s.kind, map: s.map, sw: 0, sl };
    const A = buildArmies(LINEUP, -1);
    specs = A.map((a, i) => withSt(a, defaultSpec(a), i));
    // stand: every army is a person who gives no orders, drawn up on its zone's inner edge in a line wider than the last
    // dry ground, so the flood drowns its wings while the centres stand until the waters close
    if (s.stand) specs = A.map((a, i) => {
      const n = specUnits(a, specs[i]) + 1, inner = a.zone.y0 > WORLD.h / 2 ? a.zone.y0 + 20 : a.zone.y1 - 20;
      const pos = []; for (let k = 0; k < n; k++) pos.push([Math.round(WORLD.w / 2 + (k - (n - 1) / 2) * 110), inner]);
      return validateSpec(a, { ...specs[i], f: 'custom', pos });
    });
    setupBattleN(A, specs);
    for (const r of regs) if (ARMIES[r.army].owner === 'ai') r.morale *= aiLevel(r.army).morale;
    humanArmies = s.stand ? () => ARMIES.map(B => B.id) : s.idle !== undefined ? () => [s.idle] : () => []; mode = 'none'; paused = true; started = true; countdown = 0;
  }
  if (rl.x & 2) updateFog();
  const W = WORLD.w, H = WORLD.h, men0 = ARMIES.map(A => regs.filter(r => r.army === A.id).reduce((t, r) => t + r.n0, 0));
  const dt = 1 / 30, max = 1200;
  let steps = 0, fogSeen = false, outMax = 0;
  const flankers = regs.filter(r => r.wait).map(r => r.id), stakers = regs.filter(r => r.stakes).map(r => r.id);
  const vets = regs.filter(r => r.mmax).length;
  while (!over && time < max) {
    if (s.concede && time >= s.concede.at && !ARMIES[s.concede.army].conceded) concedeArmy(s.concede.army);
    if (s.ping && !__pg && time >= s.ping.at) __pingSend(s);
    update(dt); steps++;
    if (steps % 30 === 0) {
      __pingCheck();
      __truths(W, H);
      if (fogLive() && regs.some(r => r.seenBy !== undefined && r.alive)) fogSeen = true;
      outMax = Math.max(outMax, ARMIES.filter(A => !regs.some(r => r.army === A.id && r.alive && !r.flee && !r.wait)).length);
    }
  }
  __truths(W, H);
  const pingOut = s.ping ? __pingEnd() : undefined;
  const lost = stats.lost.slice();
  ARMIES.forEach((A, i) => {
    const gone = regs.filter(r => r.army === A.id).reduce((t, r) => t + r.n0 - r.n, 0);
    if (!(lost[i] >= 0 && lost[i] <= men0[i])) __bad.push('army ' + i + ' lost ' + lost[i] + ' of ' + men0[i] + ' men');
    if (lost[i] !== gone) __bad.push('army ' + i + ' counted ' + lost[i] + ' lost but its units lost ' + gone);
  });
  if (!over) __bad.push('the battle did not end within ' + max + ' s');
  else if (!(winner === -1 || ARMIES.some(A => A.team === winner))) __bad.push('winner ' + winner + ' is no team of this battle');
  // issue 20 (D5): a battle of the new modes ends by its clock at the latest (or the flood's end, if sooner)
  const endAt = Math.min(s.kind === 'classic' && !rl.obj ? Infinity : rl.clock * 60, rl.fl ? FLOODS[rl.fl].b : Infinity);
  if (time > endAt + 2 * dt) __bad.push('the battle ran to ' + time.toFixed(1) + ' s, past its end at ' + endAt + ' s');
  const out = {
    w: over ? winner : null, t: __round(time), lost, h: __hash(), units: regs.length, men: men0,
    byClock: !!endByClock, byFlood: !!endByFlood,
    reached: {
      ...s.idle !== undefined ? { idleUp: regs.some(r => r.army === s.idle && r.alive && !r.flee), idleLost: winner !== ARMIES[s.idle].team } : {},
      obj: !!obj && obj.score.some(v => v > 0), ability: __cnt.ability, rally: __cnt.rally,
      flankIn: flankers.length ? __cnt.flankIn : 0, stakes: stakers.length, stakesBroke: stakers.filter(id => !byId.get(id).stakes).length,
      vet: vets, fwd: specs.filter(p => p.st && p.st.k === 'fwd').length,
      outOfArrows: regs.filter(r => r.t.range && !canShoot(r)).length,
      fog: fogSeen, fogLifted: ex(EX.fog) && time > FOG_LIFT && !fogLive(), armyOut: outMax,
      conceded: ARMIES.filter(A => A.conceded).length, drowned: __cnt.drowned, ping: pingOut,
      ...s.chal ? { chalWon: winner === myTeam(), chalLost: winner !== myTeam(), chalBy: chal.why || (endByFlood ? 'flood' : 'rout'), chalAtClock: chal.why === 'clock', chalAtFlood: !!endByFlood } : {},
    },
  };
  return { out, bad: __bad.slice(0, 20) };
};
`;

if (!isMainThread) {
  const { load, mulberry32, GAME } = await import('./lib/load.mjs');
  const { HARNESS } = await import('./lib/harness.mjs');
  const E = load(GAME, { extra: HARNESS + SC });
  parentPort.on('message', ({ i, s }) => {
    let r;
    try {
      Math.random = mulberry32(s.seed);
      const t0 = performance.now();
      r = E(`runScenario(${JSON.stringify(s)})`);
      r.ms = Math.round(performance.now() - t0);
    } catch (e) { r = { err: String(e && e.stack || e) }; }
    parentPort.postMessage({ i, r });
  });
} else if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), update = args.includes('--update');
  const wArg = args.find(a => a.startsWith('--workers='));
  const workers = wArg ? Math.max(1, +wArg.split('=')[1] || 1) : Math.max(1, Math.min(os.cpus().length - 1, 4));
  const only = args.filter(a => !a.startsWith('--'));
  const list = only.length ? SCENARIOS.filter(s => only.includes(s.name)) : SCENARIOS;
  if (only.length && list.length !== only.length) { console.error('Unknown battle: ' + only.filter(n => !SCENARIOS.some(s => s.name === n)).join(', ')); process.exit(2); }
  if (update && only.length) { console.error('--update rewrites every stored result: run it without names.'); process.exit(2); }

  const t0 = Date.now();
  console.log(`Scenarios: ${list.length} seeded battles on ${workers} worker thread${workers > 1 ? 's' : ''}${update ? ' (--update: results will be rewritten)' : ''}`);
  const results = await new Promise((resolve, reject) => {
    const out = new Array(list.length);
    let next = 0, done = 0;
    for (let w = 0; w < Math.min(workers, list.length); w++) {
      const W = new Worker(fileURLToPath(import.meta.url));
      const give = () => { if (next < list.length) { const i = next++; W.postMessage({ i, s: list[i] }); } else W.terminate(); };
      W.on('message', m => { out[m.i] = m.r; if (++done === list.length) resolve(out); give(); });
      W.on('error', reject);
      give();
    }
  });

  let stored = {};
  try { stored = JSON.parse(fs.readFileSync(STORE, 'utf8')).battles || {}; } catch { /* none yet */ }
  const fails = [];
  list.forEach((s, i) => {
    const r = results[i], why = [];
    if (r.err) why.push('error: ' + r.err.split('\n').slice(0, 3).join(' | '));
    else {
      why.push(...r.bad);
      for (const k of s.need || []) if (!(r.out.reached[k] ?? r.out[k])) why.push(`did not reach "${k}"`);
      if (!update) {
        const want = stored[s.name];
        if (!want) why.push('no stored result (run with --update once the battle is new)');
        else if (JSON.stringify(want) !== JSON.stringify(r.out)) {
          for (const k of new Set([...Object.keys(want), ...Object.keys(r.out)]))
            if (JSON.stringify(want[k]) !== JSON.stringify(r.out[k])) why.push(`${k}: stored ${JSON.stringify(want[k])}, now ${JSON.stringify(r.out[k])}`);
        }
      }
    }
    const o = r.out || {}, rc = o.reached || {};
    const end = o.byFlood ? ', the flood' : o.byClock ? ', the clock' : '';
    const notes = Object.entries(rc).filter(([, v]) => v && v !== 0).map(([k, v]) => v === true ? k : `${k} ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ');
    console.log(`  ${why.length ? 'FAIL' : 'pass'}  ${s.name.padEnd(34)} ${r.err ? '' : `winner ${o.w}, ${o.t} s${end}, lost ${o.lost.join('/')}  (${(r.ms / 1000).toFixed(1)} s)`}`);
    if (notes) console.log(`        reached: ${notes}`);
    for (const w of why) console.log('        ' + w);
    if (why.length) fails.push(s.name);
  });

  // the issue's cover list, across the whole set (only when every battle ran)
  if (!only.length) {
    const has = (f) => SCENARIOS.some(f), needs = k => SCENARIOS.some(s => (s.need || []).includes(k));
    const cover = {
      'Classic on each map with objectives': ['plain', 'river', 'hills'].every(m => has(s => s.kind === 'classic' && s.map === m && s.obj)),
      '2 v 2 and 3 v 3': has(s => s.kind === 'team' && s.facs.length === 4) && has(s => s.kind === 'team' && s.facs.length === 6),
      'Friends vs computer at Captain and General': has(s => s.kind === 'bots' && s.lvl === 'captain') && has(s => s.kind === 'bots' && s.lvl === 'general'),
      'all against all, 4 and 7 armies on Crossroads': [4, 7].every(n => has(s => s.kind === 'ffa' && s.map === 'crossroads' && s.facs.length === n)),
      'every stratagem': ['flankIn', 'stakes', 'fwd', 'vet'].every(needs),
      'abilities and rally': needs('ability') && needs('rally'),
      'fog past 3:00': needs('fogLifted'), 'limited arrows': needs('outOfArrows'),
      'Fast flood ending a battle': has(s => s.fl === 3 && (s.need || []).includes('byFlood')), 'a concession': needs('conceded'),
      'every nation': new Set(SCENARIOS.flatMap(s => s.facs)).size === 8,
    };
    for (const [k, v] of Object.entries(cover)) if (!v) { console.log(`  FAIL  cover list: ${k} missing`); fails.push('cover: ' + k); }
  }

  const secs = Math.round((Date.now() - t0) / 1000);
  if (update) {
    if (fails.length) { console.log(`\nNot rewritten: ${fails.length} battle(s) break a general truth or miss what they must reach.`); process.exit(1); }
    const battles = Object.fromEntries(list.map((s, i) => [s.name, results[i].out]));
    const note = 'Written by node tests/scenarios.mjs --update. Rewrite only when a change was meant to alter battles, and say so in the pull request.';
    fs.writeFileSync(STORE, JSON.stringify({ note, battles }, null, 1) + '\n');
    console.log(`\nScenarios: ${list.length} results written to tests/scenarios.json (${secs} s)`);
    process.exit(0);
  }
  console.log(fails.length ? `\nScenarios: FAILED ${fails.length} of ${list.length} (${secs} s)` : `\nScenarios: all ${list.length} passed (${secs} s)`);
  process.exit(fails.length ? 1 : 0);
}
