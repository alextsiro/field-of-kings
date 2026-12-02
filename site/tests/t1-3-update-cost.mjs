// T1.3: what one update() costs with the largest battle the game allows: eight armies, 72 units, the large field.
// The battle is all against all on Crossroads, eight armies of one nation (only equal armies share the cap of 72 evenly; the
// eight different nations together reach 68), every army filled to its cap. Every step of the whole battle is timed;
// "at the peak" is the ten seconds of battle with the most units in contact.
import { load, mulberry32, GAME } from './lib/load.mjs';
import { HARNESS } from './lib/harness.mjs';

const NATIONS = ['persia', 'rome', 'macedon'];
const eight = f => Array(8).fill(f);
const pct = (a, p) => { const s = Float64Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

export function runT13({ battles = 3 } = {}) {
  const E = load(GAME, { extra: HARNESS });
  // one battle first, unmeasured, so the measured ones run on warmed-up code as a page does after its first seconds
  Math.random = mulberry32(900);
  E(`timeUpdates(${JSON.stringify({ kind: 'ffa', facs: eight('persia'), map: 'crossroads', full: true, max: 60 })})`);
  const all = [], peak = [], rows = [];
  for (let b = 0; b < battles; b++) {
    Math.random = mulberry32(901 + b);
    const r = E(`timeUpdates(${JSON.stringify({ kind: 'ffa', facs: eight(NATIONS[b % NATIONS.length]), map: 'crossroads', sw: b, full: true })})`);
    // the 300 steps (10 s) with the most units in contact
    let best = 0, bestSum = -1, sum = 0;
    for (let i = 0; i < r.eng.length; i++) { sum += r.eng[i]; if (i >= 300) sum -= r.eng[i - 300]; if (i >= 299 && sum > bestSum) { bestSum = sum; best = i - 299; } }
    const pk = r.ms.slice(best, best + 300);
    all.push(...r.ms); peak.push(...pk);
    rows.push({ units: r.units, seconds: Math.round(r.t), steps: r.ms.length, avg: mean(r.ms), worst: Math.max(...r.ms),
      peakAvg: mean(pk), peakWorst: Math.max(...pk), inContactAtPeak: Math.round(bestSum / 300) });
  }
  const R = { rows, units: rows[0].units, steps: all.length, avg: mean(all), p99: pct(all, 0.99), worst: Math.max(...all),
    peakAvg: mean(peak), peakP99: pct(peak, 0.99), peakWorst: Math.max(...peak), over10: all.filter(v => v > 10).length };
  // target: average 4 ms or less (also at the peak), worst 10 ms or less
  R.pass = R.units === 72 && R.avg <= 4 && R.peakAvg <= 4 && R.worst <= 10;
  return R;
}

export function printT13(R) {
  const f = v => v.toFixed(2);
  console.log(`T1.3 cost of update(), ${R.units} units, 8 armies, large field (${R.steps} steps): ${R.pass ? 'PASS' : 'FAIL'}`);
  console.log(`  whole battles: average ${f(R.avg)} ms, 99 in 100 under ${f(R.p99)} ms, worst ${f(R.worst)} ms (${R.over10} steps over 10 ms)`);
  console.log(`  at the peak of the fighting: average ${f(R.peakAvg)} ms, 99 in 100 under ${f(R.peakP99)} ms, worst ${f(R.peakWorst)} ms`);
  for (const r of R.rows) console.log(`    battle of ${r.seconds} s: average ${f(r.avg)}, worst ${f(r.worst)}; peak (${r.inContactAtPeak} units in contact) average ${f(r.peakAvg)}, worst ${f(r.peakWorst)}`);
  console.log('  target: average 4 ms or less, worst 10 ms or less');
}

if (process.argv[1] && process.argv[1].endsWith('t1-3-update-cost.mjs')) { const R = runT13(); printT13(R); process.exit(R.pass ? 0 : 1); }
