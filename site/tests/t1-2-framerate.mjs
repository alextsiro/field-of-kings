// T1.2 (weak point W6): does a battle play out differently at different frame rates?
// The page calls update() once a frame with that frame's time, so a 144 Hz screen steps the battle in 1/144 s pieces
// and a slow computer in 1/20 s pieces. This runs the same seeded battles at each step size.
//
// Battles are chaotic: a different seed alone changes the winner and the length. So besides the plan's battle-by-battle
// comparison, this measures (a) the same battles at ONE step size with other seeds, as the yardstick for chance, and
// (b) averages over many battles per step size, which is where a real dependence on the frame rate shows.
import { runJobs } from './lib/pool.mjs';

export const STEPS = [20, 30, 60, 144];
const N8 = ['macedon', 'persia', 'athens', 'india', 'qin', 'sparta', 'rome', 'vikings'];
const rot = (a, k) => a.slice(k).concat(a.slice(0, k));

// the 20 battles: ten 2 v 2 (all three fields) and ten 8-army all against all
export const BATTLES = [
  ['macedon', 'rome', 'persia', 'qin', 'plain'], ['athens', 'sparta', 'india', 'vikings', 'river'],
  ['persia', 'india', 'macedon', 'athens', 'hills'], ['qin', 'vikings', 'rome', 'sparta', 'plain'],
  ['rome', 'rome', 'persia', 'persia', 'river'], ['sparta', 'macedon', 'qin', 'india', 'hills'],
  ['vikings', 'athens', 'macedon', 'persia', 'plain'], ['india', 'qin', 'sparta', 'rome', 'river'],
  ['macedon', 'macedon', 'vikings', 'vikings', 'hills'], ['athens', 'persia', 'rome', 'india', 'plain'],
].map((b, i) => ({ id: '2v2-' + (i + 1), kind: 'team', facs: b.slice(0, 4), teams: [0, 0, 1, 1], map: b[4], sw: i % 2 }))
  .concat(Array.from({ length: 10 }, (_, i) => ({ id: 'ffa8-' + (i + 1), kind: 'ffa', facs: rot(N8, i % 8), map: 'crossroads', sw: i % 8 })));

const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / Math.max(1, a.length - 1)); };
const spread = a => (Math.max(...a) - Math.min(...a)) / mean(a);   // (largest - smallest) / average

// seeds: how many different seeds per battle and step size (1 = the plan's test; more = the averages)
export async function runT12({ seeds = 1, log = () => {} } = {}) {
  const jobs = [];
  for (const b of BATTLES) for (let s = 0; s < seeds; s++) for (const hz of STEPS)
    jobs.push({ ...b, hz, dt: 1 / hz, seed: 1000 + BATTLES.indexOf(b) * 100 + s, s });
  // the yardstick for chance: every battle three more times at 1/60 s with other seeds
  const ctl = [];
  for (const b of BATTLES) for (let s = 0; s < 3; s++) ctl.push({ ...b, hz: 60, dt: 1 / 60, seed: 5000 + BATTLES.indexOf(b) * 100 + s, s: 'c' + s });
  const t0 = Date.now();
  const res = await runJobs(jobs.concat(ctl), { onDone: (d, n) => { if (d % 40 === 0 || d === n) log(`  T1.2 ${d}/${n} battles, ${Math.round((Date.now() - t0) / 1000)} s`); } });
  const bad = res.filter(r => r.err);
  if (bad.length) throw new Error('T1.2 battle failed: ' + bad[0].err);
  const J = jobs.map((j, i) => ({ ...j, ...res[i] })), C = ctl.map((j, i) => ({ ...j, ...res[jobs.length + i] }));

  // 1. the plan's comparison, battle by battle, first seed
  const rows = BATTLES.map(b => {
    const r = STEPS.map(hz => J.find(j => j.id === b.id && j.hz === hz && j.s === 0));
    const c = [r[2]].concat(C.filter(j => j.id === b.id));   // the same battle at 1/60 s: the seed above plus three others
    return { id: b.id, t: r.map(x => x.t), lost: r.map(x => x.lost), w: r.map(x => x.w),
      tSpread: spread(r.map(x => x.t)), lostSpread: spread(r.map(x => x.lost)), sameWinner: r.every(x => x.w === r[0].w),
      cT: c.map(x => x.t), cLost: c.map(x => x.lost), cW: c.map(x => x.w),
      cTSpread: spread(c.map(x => x.t)), cLostSpread: spread(c.map(x => x.lost)), cSameWinner: c.every(x => x.w === c[0].w) };
  });
  const perBattle = {
    lengthWithin10: rows.filter(r => r.tSpread <= 0.10).length, lossesWithin10: rows.filter(r => r.lostSpread <= 0.10).length,
    sameWinner: rows.filter(r => r.sameWinner).length,
    medianLengthSpread: median(rows.map(r => r.tSpread)), medianLossSpread: median(rows.map(r => r.lostSpread)),
    chance: { lengthWithin10: rows.filter(r => r.cTSpread <= 0.10).length, lossesWithin10: rows.filter(r => r.cLostSpread <= 0.10).length,
      sameWinner: rows.filter(r => r.cSameWinner).length,
      medianLengthSpread: median(rows.map(r => r.cTSpread)), medianLossSpread: median(rows.map(r => r.cLostSpread)) },
  };

  // 2. averages per step size, by kind of battle
  const avg = {};
  for (const kind of ['team', 'ffa']) {
    avg[kind] = STEPS.map(hz => {
      const g = J.filter(j => j.kind === kind && j.hz === hz);
      return { hz, n: g.length, t: mean(g.map(x => x.t)), tSe: sd(g.map(x => x.t)) / Math.sqrt(g.length),
        lost: mean(g.map(x => x.lost / x.men0)), lostSe: sd(g.map(x => x.lost / x.men0)) / Math.sqrt(g.length),
        team0: kind === 'team' ? g.filter(x => x.w === 0).length / g.length : null,
        unfinished: g.filter(x => x.w === -2).length };
    });
  }
  // largest difference between two step sizes' averages, as a share of the overall average
  const gap = (kind, key) => { const v = avg[kind].map(a => a[key]); return (Math.max(...v) - Math.min(...v)) / mean(v); };
  const gaps = { teamLength: gap('team', 't'), teamLosses: gap('team', 'lost'), ffaLength: gap('ffa', 't'), ffaLosses: gap('ffa', 'lost') };
  return { seeds, battles: J.length + C.length, seconds: Math.round((Date.now() - t0) / 1000), rows, perBattle, avg, gaps };
}
function median(a) { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

export function printT12(R) {
  const pc = v => (v * 100).toFixed(0) + '%';
  console.log(`T1.2 frame rate: ${R.battles} battles in ${R.seconds} s (${R.seeds} seed${R.seeds > 1 ? 's' : ''} per battle and step size)`);
  console.log('  Battle by battle, the same seed at 1/20, 1/30, 1/60 and 1/144 s (plan target in brackets):');
  console.log(`    length within 10%: ${R.perBattle.lengthWithin10}/20 (20)   losses within 10%: ${R.perBattle.lossesWithin10}/20 (20)   same winner: ${R.perBattle.sameWinner}/20 (17)`);
  console.log(`    median spread: length ${pc(R.perBattle.medianLengthSpread)}, losses ${pc(R.perBattle.medianLossSpread)}`);
  console.log('  Yardstick for chance, the same battles four times at 1/60 s with different seeds:');
  console.log(`    length within 10%: ${R.perBattle.chance.lengthWithin10}/20   losses within 10%: ${R.perBattle.chance.lossesWithin10}/20   same winner: ${R.perBattle.chance.sameWinner}/20`);
  console.log(`    median spread: length ${pc(R.perBattle.chance.medianLengthSpread)}, losses ${pc(R.perBattle.chance.medianLossSpread)}`);
  for (const kind of ['team', 'ffa']) {
    console.log(`  Averages, ${kind === 'team' ? '2 v 2' : '8-army all against all'}:`);
    for (const a of R.avg[kind])
      console.log(`    1/${String(a.hz).padEnd(3)} s  n=${a.n}  length ${a.t.toFixed(0)} s (±${a.tSe.toFixed(0)})  men lost ${pc(a.lost)} (±${(a.lostSe * 100).toFixed(1)})` +
        (a.team0 != null ? `  first team wins ${pc(a.team0)}` : '') + (a.unfinished ? `  unfinished ${a.unfinished}` : ''));
  }
  console.log(`  Largest gap between step sizes: 2 v 2 length ${pc(R.gaps.teamLength)}, losses ${pc(R.gaps.teamLosses)}; all against all length ${pc(R.gaps.ffaLength)}, losses ${pc(R.gaps.ffaLosses)}`);
}

if (process.argv[1] && process.argv[1].endsWith('t1-2-framerate.mjs')) {
  const seeds = +(process.argv[2] || 1);
  const R = await runT12({ seeds, log: s => console.log(s) });
  printT12(R);
  if (process.argv[3]) (await import('node:fs')).writeFileSync(process.argv[3], JSON.stringify(R, null, 1));
}
