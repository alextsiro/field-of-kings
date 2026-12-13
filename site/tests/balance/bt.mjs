// Bradley-Terry fit per actual army composition (CLAUDE.md, "Balance targets and results": the method of Dec 2026).
// In a team battle each side is one player: its nation and the units its armies actually fielded (the comps of the
// result lines, so the same army counts as the same player whatever NK or forced pick produced it). Pool as many runs
// as you like; the fit finds a strength for every player from who beat whom. A side's "even" rate is its expected win
// rate against a side of average strength; per nation, the composition nearest 50% is marked with *: the army that
// plays even.
//   node tests/balance/bt.mjs results.jsonl [more.jsonl ...] [--nation rome] [--min 10] [--size 2]
// --size: only battles with this many armies a side; --min: list only players with at least this many battles
// (all battles are still used in the fit). Draws count as half a win for each side. Every player also gets one
// win and one loss against a player of average strength, so a side that won or lost everything still gets a finite
// strength (this pulls small samples a little towards 50%).
// All against all results are skipped (no two sides).
import { args, readLines } from './lib.mjs';

const a = args();
if (!a._.length) { console.error('usage: node tests/balance/bt.mjs results.jsonl [...] [--nation N] [--min N] [--size N]'); process.exit(2); }
const rows = a._.flatMap(f => readLines(f)).filter(r => !r.err && r.kind !== 'ffa' && r.comps);
const size = a.size ? Number(a.size) : null;

const keyOf = (r, t) => {
  const js = r.facs.map((_, j) => j).filter(j => r.teams[j] === t);
  const facs = [...new Set(js.map(j => r.facs[j]))].join('+');
  const comps = [...new Set(js.map(j => r.comps[j]))].join(' / ');
  return `${facs} ${comps}`;
};
const games = [];
for (const r of rows) {
  const n0 = r.teams.filter(t => t === 0).length;
  if (size && (n0 !== size || r.teams.length - n0 !== size)) continue;
  games.push({ p: keyOf(r, 0), q: keyOf(r, 1), s: r.w === 0 ? 1 : r.w === 1 ? 0 : 0.5 });
}
if (!games.length) { console.log('no team battles to fit'); process.exit(0); }
const players = [...new Set(games.flatMap(g => [g.p, g.q]))];
const ix = new Map(players.map((p, i) => [p, i]));
const N = players.length, W = new Float64Array(N), n = new Float64Array(N);
const pairs = new Map();   // i*N+j -> battles between i and j
for (const g of games) {
  const i = ix.get(g.p), j = ix.get(g.q);
  W[i] += g.s; W[j] += 1 - g.s; n[i]++; n[j]++;
  const k = Math.min(i, j) * N + Math.max(i, j);
  pairs.set(k, (pairs.get(k) || 0) + 1);
}
// minorisation-maximisation (Hunter 2004) with the virtual win and loss against strength 1
let p = new Float64Array(N).fill(1);
for (let it = 0; it < 10000; it++) {
  const den = new Float64Array(N);
  for (const [k, c] of pairs) {
    const i = Math.floor(k / N), j = k % N, v = c / (p[i] + p[j]);
    den[i] += v; den[j] += v;
  }
  const q = new Float64Array(N);
  let change = 0;
  for (let i = 0; i < N; i++) {
    q[i] = (W[i] + 1) / (den[i] + 2 / (p[i] + 1));
    change = Math.max(change, Math.abs(Math.log(q[i] / p[i])));
  }
  p = q;
  if (change < 1e-10) break;
}
// average strength 1 (geometric mean over players, weighted by battles)
const meanLog = players.reduce((s, _, i) => s + n[i] * Math.log(p[i]), 0) / n.reduce((s, v) => s + v, 0);
const logit = players.map((_, i) => Math.log(p[i]) - meanLog);

const rowsOut = players.map((key, i) => ({ key, nation: key.split(' ')[0], n: n[i], w: W[i], L: logit[i], even: 1 / (1 + Math.exp(-logit[i])) }))
  .filter(x => (!a.nation || x.nation.split('+').includes(a.nation)) && x.n >= Number(a.min || 0));
const nations = [...new Set(rowsOut.map(x => x.nation))].sort();
console.log(`${games.length} battles, ${N} players (nation and the units each army fielded, in roster order)\n`);
console.log('player (nation, units)                     battles   won   strength  vs average');
for (const f of nations) {
  const mine = rowsOut.filter(x => x.nation === f).sort((x, y) => y.L - x.L);
  const best = mine.reduce((b, x) => Math.abs(x.even - 0.5) < Math.abs(b.even - 0.5) ? x : b);
  for (const x of mine)
    console.log(`${(x === best ? '* ' : '  ') + x.key.padEnd(40)} ${String(x.n).padStart(7)} ${(100 * x.w / x.n).toFixed(0).padStart(5)}%  ${((x.L >= 0 ? '+' : '-') + Math.abs(x.L).toFixed(2)).padStart(9)}  ${(100 * x.even).toFixed(1).padStart(8)}%`);
}
