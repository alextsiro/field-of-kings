// Plays a job list of balance battles over worker threads and writes one line of JSON per battle, in job order.
//   node tests/balance/run.mjs jobs.jsonl --out results.jsonl [--workers 3] [--resume] [--game path/to/index.html]
// A job file has one job per line (make.mjs writes them; the fields are listed in lib.mjs above BALANCE). Each result
// line is the job (without its options) plus: w = winning team (all against all: winning army), -1 a draw, -2 not
// over by job.max; t = battle time in seconds; lostBy = men lost per army; men0 = men per army at the start;
// comps = each army's units in roster order ('2-2-1-2-1'); h = a hash of every unit's final position; half = the army
// with the most men still fighting at half the battle's length (-1 a tie).
// Issue 25: c1 = battle time of the first man lost (-1 none); m180 = men still fighting per army at 3:00 (only when the
// battle lasted that long).
// Same jobs, same seeds, same game file: the same lines, whatever the number of workers.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

if (!isMainThread) {
  const { load, mulberry32 } = await import('../lib/load.mjs');
  const { HARNESS } = await import('../lib/harness.mjs');
  const { BALANCE } = await import('./lib.mjs');
  // a fresh copy of the game for every battle, so nothing left over from one battle (unit ids, the computer's memory)
  // can change the next and the results never depend on which worker played what
  parentPort.on('message', ({ i, job }) => {
    let r;
    try {
      const E = load(workerData.game, { extra: HARNESS + BALANCE });
      Math.random = mulberry32(job.seed);
      const t0 = performance.now();
      r = E(`balanceBattle(${JSON.stringify(job)})`);
      r.ms = Math.round(performance.now() - t0);
    } catch (e) { r = { err: String(e && e.stack || e) }; }
    parentPort.postMessage({ i, r });
  });
} else {
  const { args, readLines } = await import('./lib.mjs');
  const { GAME } = await import('../lib/load.mjs');
  const a = args();
  const file = a._[0];
  if (!file || !a.out) {
    console.error('usage: node tests/balance/run.mjs jobs.jsonl --out results.jsonl [--workers N] [--resume] [--game file]');
    process.exit(2);
  }
  const jobs = readLines(file);
  const game = a.game ? path.resolve(a.game) : GAME;
  const workers = Math.max(1, Math.min(Number(a.workers) || Math.max(1, os.cpus().length - 1), jobs.length || 1));
  // --resume: keep the lines already written for the first jobs and play only the rest
  let have = [];
  if (a.resume && fs.existsSync(a.out)) {
    have = readLines(a.out);
    for (let k = 0; k < have.length; k++) if (have[k].i !== k || have[k].seed !== jobs[k]?.seed) { have = have.slice(0, k); break; }
  }
  const out = fs.openSync(a.out, 'w');
  for (const r of have) fs.writeSync(out, JSON.stringify(r) + '\n');
  const todo = jobs.map((job, i) => ({ i, job })).slice(have.length);
  // the line written for a battle: what was played and how it ended (ms, the time it took, goes to the screen only)
  const lineOf = (i, job, r) => {
    const { kind, map, facs, teams, sw, seed, nk, force, presetN, x, obj, full, lvl } = job;
    return { i, kind, map, facs, teams, sw: sw || 0, seed, ...(nk ? { nk } : {}), ...(force ? { force } : {}), ...(presetN ? { presetN } : {}),
      ...(x != null ? { x } : {}), ...(obj ? { obj } : {}), ...(full ? { full } : {}), ...(lvl ? { lvl } : {}),
      w: r.w, ...(r.half != null ? { half: r.half } : {}), t: r.t, lostBy: r.lostBy, men0: r.men0, comps: r.comps, h: r.h, ...(r.c1 != null ? { c1: r.c1 } : {}), ...(r.m180 ? { m180: r.m180 } : {}) };
  };
  const t0 = Date.now();
  const ready = new Map();
  let next = have.length, given = 0, done = 0, errors = 0, msSum = 0;
  const flush = () => {
    while (ready.has(next)) { fs.writeSync(out, JSON.stringify(ready.get(next)) + '\n'); ready.delete(next); next++; }
  };
  console.error(`${todo.length} battles to play (${have.length} kept) on ${workers} worker${workers === 1 ? '' : 's'}, game ${path.relative(process.cwd(), game)}`);
  await new Promise((resolve, reject) => {
    if (!todo.length) return resolve();
    const n = Math.min(workers, todo.length);
    for (let w = 0; w < n; w++) {
      const W = new Worker(fileURLToPath(import.meta.url), { workerData: { game } });
      const give = () => { if (given < todo.length) W.postMessage(todo[given++]); else W.terminate(); };
      W.on('message', ({ i, r }) => {
        if (r.err) { errors++; console.error(`job ${i} failed: ${r.err}`); ready.set(i, { i, seed: jobs[i].seed, err: r.err }); }
        else { ready.set(i, lineOf(i, jobs[i], r)); msSum += r.ms; }
        done++;
        flush();
        if (done % 10 === 0 || done === todo.length) {
          const s = (Date.now() - t0) / 1000, left = s / done * (todo.length - done);
          process.stderr.write(`\r${done}/${todo.length} battles, ${s.toFixed(0)} s, about ${Math.ceil(left / 60)} min left   `);
        }
        if (done === todo.length) resolve();
        give();
      });
      W.on('error', reject);
      give();
    }
  });
  fs.closeSync(out);
  const s = (Date.now() - t0) / 1000;
  console.error(`\ndone: ${todo.length} battles in ${s.toFixed(0)} s (${(todo.length / s).toFixed(2)} a second; one battle ${(msSum / Math.max(1, done - errors) / 1000).toFixed(1)} s of work on average), ${errors} failed -> ${a.out}`);
  process.exit(errors ? 1 : 0);
}
