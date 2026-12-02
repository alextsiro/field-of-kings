// A small pool of worker threads: each loads the game once and runs the battle jobs handed to it.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export function runJobs(jobs, { workers = Math.max(1, Math.min(os.cpus().length - 2, 14)), onDone } = {}) {
  return new Promise((resolve, reject) => {
    const out = new Array(jobs.length);
    let next = 0, done = 0;
    if (!jobs.length) return resolve(out);
    const n = Math.min(workers, jobs.length);
    for (let w = 0; w < n; w++) {
      const W = new Worker(fileURLToPath(import.meta.url));
      const give = () => { if (next < jobs.length) { const i = next++; W.postMessage({ i, job: jobs[i] }); } else W.terminate(); };
      W.on('message', m => {
        out[m.i] = m.r; done++;
        if (onDone) onDone(done, jobs.length);
        if (done === jobs.length) resolve(out);
        give();
      });
      W.on('error', reject);
      give();
    }
  });
}

if (!isMainThread) {
  const { load, mulberry32, GAME } = await import('./load.mjs');
  const { HARNESS } = await import('./harness.mjs');
  const E = load(GAME, { extra: HARNESS });
  parentPort.on('message', ({ i, job }) => {
    let r;
    try {
      Math.random = mulberry32(job.seed);
      const t0 = performance.now();
      r = E(`runBattleN(${JSON.stringify(job)})`);
      r.ms = Math.round(performance.now() - t0);
    } catch (e) { r = { err: String(e && e.stack || e) }; }
    parentPort.postMessage({ i, r });
  });
}
