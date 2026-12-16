// Win rates from balance results: per nation, per nation and field, and per start position, with battle counts and a
// 95% range (Wilson). Draws, and battles not over by their time limit, count as a share of a win (half in a team battle).
//   node tests/balance/sum.mjs results.jsonl [more.jsonl ...] [--ref 2v2|3v3|4v4] [--within 3]
// --ref prints the December 2026 figure from CLAUDE.md beside each nation and the difference; with --within N the
// command fails (exit 1) when any nation is more than N points from it. A file mixing several kinds of battle is
// summed per kind (2 v 2, 3 v 3, all against all of 6, ...).
import { NATIONS, args, readLines, wilson } from './lib.mjs';

// CLAUDE.md, "Balance targets and results" (Dec 2026, Historical presets, computer on every side as 'peer')
const REF = {
  '2v2': { rome: 58, qin: 55, vikings: 51, sparta: 50, india: 50, persia: 49, athens: 44, macedon: 43 },
  '3v3': { persia: 56, rome: 53, vikings: 53, athens: 50, india: 50, qin: 49, macedon: 46, sparta: 44 },
  '4v4': { india: 61, rome: 60, qin: 60, macedon: 47, persia: 44, sparta: 44, vikings: 43, athens: 42 },
};

const a = args();
if (!a._.length) { console.error('usage: node tests/balance/sum.mjs results.jsonl [...] [--ref 2v2|3v3|4v4] [--within N]'); process.exit(2); }
const rows = a._.flatMap(f => readLines(f));
const errs = rows.filter(r => r.err);
const ok = rows.filter(r => !r.err);
const pct = v => (100 * v).toFixed(1).padStart(5);
const groupOf = r => r.kind === 'ffa' ? `all against all of ${r.facs.length}` : r.kind === 'classic' ? `Classic at ${r.lvl || 'major'}` : (() => {
  const n0 = r.teams.filter(t => t === 0).length, n1 = r.teams.length - n0;
  return `${r.kind === 'bots' ? 'friends vs computer' : 'team'} ${n0}v${n1}${r.kind === 'bots' ? ' at ' + (r.lvl || 'major') : ''}`;
})();

// one record per nation and side of every battle: score 1 a win, 0 a loss, a share for a draw
function records(r) {
  const out = [], n = r.facs.length;
  if (r.kind === 'ffa') {
    r.facs.forEach((f, j) => out.push({ nation: f, map: r.map, start: `place ${(j + (r.sw || 0)) % n}`, s: r.w === j ? 1 : r.w < 0 ? 1 / n : 0, draw: r.w < 0 }));
    return out;
  }
  for (const t of [0, 1]) {
    const south = (t === 0) === !((r.sw || 0) % 2);
    for (const f of new Set(r.facs.filter((_, j) => r.teams[j] === t)))
      out.push({ nation: f, map: r.map, start: south ? 'south' : 'north', s: r.w === t ? 1 : r.w < 0 ? 0.5 : 0, draw: r.w < 0 });
  }
  return out;
}
function table(recs, keyOf, keys) {
  const m = new Map();
  for (const x of recs) { const k = keyOf(x); const v = m.get(k) || { n: 0, w: 0, d: 0 }; v.n++; v.w += x.s; v.d += x.draw ? 1 : 0; m.set(k, v); }
  return (keys || [...m.keys()].sort()).filter(k => m.has(k)).map(k => ({ k, ...m.get(k) }));
}

let fail = false;
const groups = new Map();
for (const r of ok) { const g = groupOf(r); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); }
for (const [g, rs] of groups) {
  const recs = rs.flatMap(records);
  const notOver = rs.filter(r => r.w === -2).length, draws = rs.filter(r => r.w === -1).length;
  const avgT = rs.reduce((s, r) => s + r.t, 0) / rs.length;
  console.log(`\n== ${g}: ${rs.length} battles, average length ${(avgT / 60).toFixed(1)} min, ${draws} draws, ${notOver} not over by the time limit`);
  if (rs[0].kind === 'ffa') console.log(`(all against all: an army wins ${pct(1 / rs[0].facs.length).trim()}% by chance alone)`);
  const ref = a.ref && REF[a.ref];
  console.log(`\nnation      battles   wins  draws   rate   95% range${ref ? '      Dec 2026  diff' : ''}`);
  const nat = table(recs, x => x.nation, [...NATIONS].sort());
  nat.sort((p, q) => q.w / q.n - p.w / p.n);
  for (const v of nat) {
    const [lo, hi] = wilson(v.w, v.n);
    let line = `${v.k.padEnd(10)} ${String(v.n).padStart(8)} ${v.w.toFixed(1).padStart(6)} ${String(v.d).padStart(6)}  ${pct(v.w / v.n)}%  ${pct(lo)}-${pct(hi).trim()}%`;
    if (ref && ref[v.k] != null) {
      const d = 100 * v.w / v.n - ref[v.k];
      line += `   ${String(ref[v.k]).padStart(8)}%  ${(d >= 0 ? '+' : '') + d.toFixed(1)}`;
      if (a.within != null && Math.abs(d) > Number(a.within)) { line += '  OUTSIDE'; fail = true; }
    }
    console.log(line);
  }
  const maps = [...new Set(rs.map(r => r.map))];
  console.log(`\nnation by field (rate, battles)`);
  console.log('nation     ' + maps.map(m => m.padStart(14)).join(''));
  for (const f of nat.map(v => v.k)) {
    const per = table(recs.filter(x => x.nation === f), x => x.map, maps);
    console.log(f.padEnd(10) + ' ' + maps.map(m => { const v = per.find(p => p.k === m); return (v ? `${pct(v.w / v.n)}% ${String(v.n).padStart(4)}` : '-').padStart(14); }).join(''));
  }
  console.log(`\nby start position`);
  for (const v of table(recs, x => x.start)) {
    const [lo, hi] = wilson(v.w, v.n);
    console.log(`${v.k.padEnd(10)} ${String(v.n).padStart(8)} ${v.w.toFixed(1).padStart(6)}  ${pct(v.w / v.n)}%  ${pct(lo)}-${pct(hi).trim()}%`);
  }
  // issue 24: uneven teams, the smaller team's rate; Friends vs computer, the friends' (team 0) rate
  const side = t => { const v = { n: 0, w: 0 }; for (const r of rs) { v.n++; v.w += r.w === t ? 1 : r.w < 0 ? 0.5 : 0; } return v; };
  const team0 = rs[0].teams && rs[0].teams.filter(t => t === 0).length, team1 = rs[0].teams && rs[0].teams.length - team0;
  if (rs[0].kind !== 'ffa' && (team0 !== team1 || rs[0].kind === 'bots')) {
    const t = rs[0].kind === 'bots' ? 0 : team0 < team1 ? 0 : 1, v = side(t), [lo, hi] = wilson(v.w, v.n);
    console.log(`\n${rs[0].kind === 'bots' ? 'the friends' : 'the smaller team'} won ${v.w} of ${v.n}: ${pct(v.w / v.n).trim()}%  (95% ${pct(lo).trim()}-${pct(hi).trim()}%)`);
  }
  // the army with the most men still fighting at half the battle's length (results with 'half', issue 23)
  const hr = rs.filter(r => r.kind === 'ffa' && r.half != null && r.half >= 0);
  if (hr.length) {
    const hw = hr.filter(r => r.w === r.half).length, [lo, hi] = wilson(hw, hr.length);
    console.log(`
leader at half time wins ${hw} of ${hr.length}: ${pct(hw / hr.length).trim()}%  (95% ${pct(lo).trim()}-${pct(hi).trim()}%; chance alone ${pct(1 / rs[0].facs.length).trim()}%)`);
  }
}
if (errs.length) console.log(`\n${errs.length} battles failed (lines with err); not counted`);
if (a.within != null && a.ref) console.log(fail ? `\nFAIL: a nation is more than ${a.within} points from the December figure` : `\nPASS: every nation within ${a.within} points of the December figure`);
process.exit(fail || errs.length ? 1 : 0);
