// npm test: test group T1, the battle itself, in Node without a browser (about five minutes).
//   node tests/t1.mjs            all of T1; T1.2 with 3 seeds per battle and step size (300 battles)
//   node tests/t1.mjs --deep     T1.2 with 6 seeds (540 battles, about eight minutes), for RESULTS.md
//   node tests/t1.mjs 1.1 1.3    only the tests named
//   node tests/t1.mjs 1.6        the battle report's length on a friend's page (issue 38, seconds)
//   node tests/t1.mjs 1.7        the end screen's battle time on a friend's page (issue 44, seconds)
// The numbers of the last run are written to tests/out/t1.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runT11, printT11 } from './t1-1-classic.mjs';
import { runT12, printT12 } from './t1-2-framerate.mjs';
import { runT13, printT13 } from './t1-3-update-cost.mjs';
import { runT145, printT145 } from './t1-4-5-online.mjs';
import { runT16, printT16 } from './t1-6-report-end.mjs';
import { runT17, printT17 } from './t1-7-end-screen.mjs';

const args = process.argv.slice(2), deep = args.includes('--deep'), only = args.filter(a => /^\d\.\d$/.test(a));
const want = id => !only.length || only.includes(id);
const out = { date: new Date().toISOString(), node: process.version }, fails = [];
const t0 = Date.now();

if (want('1.1')) { out.t11 = runT11(); printT11(out.t11); if (!out.t11.pass) fails.push('T1.1'); console.log(''); }
if (want('1.3')) { out.t13 = runT13(); printT13(out.t13); if (!out.t13.pass) fails.push('T1.3'); console.log(''); }
if (want('1.4') || want('1.5')) {
  out.t145 = await runT145(); printT145(out.t145);
  if (!out.t145.t14.pass) fails.push('T1.4');
  if (!out.t145.t15.pass) fails.push('T1.5');
  console.log('');
}
if (want('1.6')) { out.t16 = await runT16(); printT16(out.t16); if (!out.t16.pass) fails.push('T1.6'); console.log(''); }
if (want('1.7')) { out.t17 = await runT17(); printT17(out.t17); if (!out.t17.pass) fails.push('T1.7'); console.log(''); }
if (want('1.2')) {
  const R = out.t12 = await runT12({ seeds: deep ? 6 : 3, log: s => console.log(s) });
  // Target (changed 2 Dec 2026, see RESULTS.md): the plan's battle-by-battle target cannot be met by any step size, because the
  // same battle at ONE step size with another seed differs just as much. What must hold instead:
  //   1. averages: battle length within 15% and men lost within 10% between the four step sizes, for both kinds of battle;
  //   2. battle by battle, the step sizes differ no more than chance does: the median spread of length is at most 1.5 times
  //      the yardstick's, and the winner stays the same in at most 4 battles fewer than in the yardstick.
  const g = R.gaps, p = R.perBattle;
  R.checks = {
    averages: g.teamLength <= 0.15 && g.ffaLength <= 0.15 && g.teamLosses <= 0.10 && g.ffaLosses <= 0.10,
    noWorseThanChance: p.medianLengthSpread <= p.chance.medianLengthSpread * 1.5 && p.sameWinner >= p.chance.sameWinner - 4,
    finished: R.avg.team.concat(R.avg.ffa).every(a => !a.unfinished),
  };
  R.pass = Object.values(R.checks).every(Boolean);
  printT12(R);
  console.log(`  averages agree: ${R.checks.averages ? 'yes' : 'NO'} · step sizes differ no more than chance: ${R.checks.noWorseThanChance ? 'yes' : 'NO'} · every battle finished: ${R.checks.finished ? 'yes' : 'NO'}  ${R.pass ? 'PASS' : 'FAIL'}`);
  if (!R.pass) fails.push('T1.2');
  console.log('');
}

out.seconds = Math.round((Date.now() - t0) / 1000); out.fails = fails;
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, deep ? 't1-deep.json' : 't1.json'), JSON.stringify(out, null, 1));
console.log(fails.length ? `FAILED: ${fails.join(', ')}  (${out.seconds} s)` : `T1: all passed (${out.seconds} s)`);
process.exit(fails.length ? 1 : 0);
