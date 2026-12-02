// Code run inside the game's own scope by the Node tests: battles with the computer on every side.
export const HARNESS = `
showEnd = () => {}; banner = () => {};
var __slots = function (facs, teamOf, kinds) {
  const sl = [];
  for (let i = 0; i < 8; i++) sl.push({ k: 'x', team: 0, fac: 'macedon', lvl: 'major', hc: 100 });
  facs.forEach((f, i) => sl[i] = { k: kinds ? kinds[i][0] : 'a', team: teamOf ? teamOf[i] : 0, fac: f, lvl: 'major', hc: 100, peer: kinds && kinds[i][1] || 0 });
  return sl;
};
var __hash = function () {
  let h = 0; for (const g of regs) h = (h * 31 + Math.round(g.x * 10) * 7 + Math.round(g.y * 10)) % 1000000007;
  return h;
};
// an army filled to its unit cap (so eight armies field the full 72 units): the Historical pick, then the cheapest
// kind added while the budget allows, trading the dearest unit for a cheap one when it does not
var fullSpec = function (A) {
  const fac = A.faction, R = ROSTER[fac], c = { ...presetFor(A, fac, 'Historical') }, budget = budgetOf(A, fac);
  const cost = () => R.reduce((t, e) => t + e.cost * (c[e.type] || 0), 0), units = () => R.reduce((t, e) => t + (c[e.type] || 0), 0);
  const cheap = R.reduce((b, e) => e.cost < b.cost ? e : b);
  for (let guard = 0; units() < A.cap && guard < 200; guard++) {
    if (cost() + cheap.cost <= budget) { c[cheap.type] = (c[cheap.type] || 0) + 1; continue; }
    const dear = R.filter(e => c[e.type] > 0 && e.cost > cheap.cost).reduce((b, e) => !b || e.cost > b.cost ? e : b, null);
    if (!dear) break;
    c[dear.type]--;
  }
  return validateSpec(A, { faction: fac, f: 'line', c });
};
// set up a battle in the new modes; every army is an unhandicapped stand-in for a person ('peer') commanded by the computer
// job: { kind: 'team' | 'ffa', facs: [...], teams: [0,0,1,1] (team only), map, sw, x, obj, clock, full: fill every army to its cap }
var setupN = function (job) {
  KIND = job.kind; rules = { obj: !!job.obj, clock: job.clock || 12, hc: { mac: 100, per: 100 }, x: job.x == null ? 1 : job.x };
  const L = { kind: job.kind, map: job.map, sw: job.sw || 0, sl: __slots(job.facs, job.teams) };
  LINEUP = L;
  const A = buildArmies(L, -1);
  for (const a of A) a.owner = 'peer';
  setupBattleN(A, A.map(a => job.full ? fullSpec(a) : defaultSpec(a)));
  humanArmies = () => [];
  mode = 'none'; paused = true; started = true; countdown = 0;
};
// run it to the end with a fixed time step job.dt; job.max = longest battle time in seconds
var runBattleN = function (job) {
  setupN(job);
  const dt = job.dt || 1 / 30, max = job.max || 1200;
  let steps = 0;
  while (!over && time < max) { update(dt); steps++; }
  const men0 = regs.reduce((s, r) => s + r.n0, 0), lost = stats.lost.reduce((s, v) => s + v, 0);
  return { w: over ? winner : -2, t: +time.toFixed(3), steps, units: regs.length, men0, lost, lostBy: stats.lost.slice(), h: __hash() };
};
// T1.3: the time one update() takes, step by step through a whole battle
var timeUpdates = function (job) {
  setupN(job);
  const dt = 1 / 30, ms = [], eng = [];
  while (!over && time < (job.max || 1200)) {
    const t0 = performance.now(); update(dt); ms.push(performance.now() - t0);
    let e = 0; for (const r of regs) if (r.alive && r.engaged.length) e++;
    eng.push(e);
  }
  return { ms, eng, units: regs.length, t: time, w: winner };
};
`;
