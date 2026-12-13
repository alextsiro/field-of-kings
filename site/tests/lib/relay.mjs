// Starts the site (built page and relay) under `wrangler dev` on 127.0.0.1 for tests, and stops it again.
// wrangler dev runs Cloudflare's own runtime (workerd) on this computer; no account is needed.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// True when nothing listens on 127.0.0.1:port.
const portFree = port => new Promise(res => {
  const srv = net.createServer().once('error', () => res(false)).once('listening', () => srv.close(() => res(true)));
  srv.listen(port, '127.0.0.1');
});

// Ports claimed by test runs on this computer: one file per port in the temporary folder, holding the claiming
// process's id. A run keeps its claim until it exits, so a relay it stops and starts again (T2.6, T2.9) finds its port
// still its own, and a run starting meanwhile skips it even while nothing listens there.
const CLAIMS = path.join(os.tmpdir(), 'field-of-kings-relay-ports');
const mine = new Set();
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const claimFile = port => path.join(CLAIMS, String(port));
// The id of the live process that claims the port, or 0.
function claimedBy(port) {
  let pid = 0;
  try { pid = Number(fs.readFileSync(claimFile(port), 'utf8')) || 0; } catch { return 0; }
  return pid && (pid === process.pid || alive(pid)) ? pid : 0;
}
// Claims the port for this process: 0 when done (or already ours), else the id of the live process that holds it.
// The file is created only if missing ('wx'), so two runs starting at the same moment cannot both take a port.
function claim(port) {
  fs.mkdirSync(CLAIMS, { recursive: true });
  for (let i = 0; i < 3; i++) {
    try { fs.writeFileSync(claimFile(port), String(process.pid), { flag: 'wx' }); mine.add(port); return 0; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    const pid = claimedBy(port);
    if (pid === process.pid) { mine.add(port); return 0; }
    if (pid) return pid;
    try { fs.unlinkSync(claimFile(port)); } catch { /* another run cleared it first */ }   // left by a run that ended
  }
  return claimedBy(port) || -1;
}
function unclaim(port) { mine.delete(port); try { fs.unlinkSync(claimFile(port)); } catch { /* gone */ } }
process.once('exit', () => { for (const p of mine) if (claimedBy(p) === process.pid) unclaim(p); });

// port: the port asked for; when another program (another test run, another checkout's relay) already holds it or a
// run on this computer claims it, the next free one is taken, so a test never talks to someone else's relay. Callers
// use the returned url and ws.
// strict: start on exactly this port or fail with an error naming it (for restarts, whose pages still point there).
// Waits up to 10 s for the port to be let go (a relay just stopped) and fails at once if another run claims it.
// vars: settings for the Worker, e.g. { PRETEND_FULL: '1' } (step 3.9's daily-allowance refusal, for tests)
export async function startRelay(port = 8793, { quiet = true, vars = {}, strict = false } = {}) {
  const asked = port;
  if (strict) {
    const pid = claim(port);
    if (pid) throw new Error(`port ${port} is claimed by another test run${pid > 0 ? ` (process ${pid})` : ''}; the relay cannot restart there`);
    const t = Date.now();
    while (!(await portFree(port))) {
      if (Date.now() - t > 10000) throw new Error(`port ${port} is still taken after 10 s; the relay cannot restart there`);
      await new Promise(r => setTimeout(r, 250));
    }
  } else {
    for (;;) {
      const had = mine.has(port);
      if (!claim(port)) { if (await portFree(port)) break; if (!had) unclaim(port); }
      if (++port > asked + 100) throw new Error(`no free port from ${asked} to ${port - 1}`);
    }
  }
  // the page this checkout built: what answers must be it (and not a page served by some other program)
  let own = null;
  try { own = fs.readFileSync(path.join(SITE, 'dist', 'index.html'), 'utf8'); } catch { /* not built yet: wrangler says so */ }
  const bin = path.join(SITE, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  // --inspector-port 0: the debugger port is left to the system. Otherwise every wrangler dev probes from 9229, and two
  // starting at the same moment (runs side by side) both pick the same one and one stops with "Address already in use".
  const child = spawn(process.execPath, [bin, 'dev', '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', '0', '--log-level', 'warn', '--show-interactive-dev-session=false', ...Object.entries(vars).map(([k, v]) => '--var=' + k + ':' + v)],
    { cwd: SITE, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' } });
  let log = '';
  child.stdout.on('data', d => { log += d; if (!quiet) process.stdout.write(d); });
  child.stderr.on('data', d => { log += d; if (!quiet) process.stderr.write(d); });
  const url = `http://127.0.0.1:${port}`;
  const t0 = Date.now();
  for (;;) {
    if (child.exitCode !== null) throw new Error(`wrangler dev on port ${port} stopped:\n` + log);
    try { const r = await fetch(url + '/'); if (r.status === 200 && (own === null || (await r.text()) === own)) { await new Promise(r => setTimeout(r, 300)); if (child.exitCode === null) break; } } catch { /* not up yet */ }
    if (Date.now() - t0 > 60000) { child.kill(); throw new Error(`wrangler dev on port ${port} did not serve this checkout's page in 60 s:\n` + log); }
    await new Promise(r => setTimeout(r, 300));
  }
  return {
    url, ws: url.replace('http', 'ws'), port, log: () => log, child,
    async stop() {
      if (child.exitCode !== null) return;
      const done = new Promise(r => child.once('exit', r));
      child.kill();
      // wrangler leaves workerd running if killed too quickly on Windows; make sure the whole tree goes
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      await Promise.race([done, new Promise(r => setTimeout(r, 5000))]);
    },
  };
}
