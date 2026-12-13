// Starts the site (built page and relay) under `wrangler dev` on 127.0.0.1 for tests, and stops it again.
// wrangler dev runs Cloudflare's own runtime (workerd) on this computer; no account is needed.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// True when nothing listens on 127.0.0.1:port.
const portFree = port => new Promise(res => {
  const srv = net.createServer().once('error', () => res(false)).once('listening', () => srv.close(() => res(true)));
  srv.listen(port, '127.0.0.1');
});

// port: the port asked for; when another program (another test run, another checkout's relay) already holds it, the
// next free one is taken, so a test never talks to someone else's relay. Callers use the returned url and ws.
// vars: settings for the Worker, e.g. { PRETEND_FULL: '1' } (step 3.9's daily-allowance refusal, for tests)
export async function startRelay(port = 8793, { quiet = true, vars = {} } = {}) {
  const asked = port;
  while (!(await portFree(port))) if (++port > asked + 100) throw new Error(`no free port from ${asked} to ${port - 1}`);
  // the page this checkout built: what answers must be it (and not a page served by some other program)
  let own = null;
  try { own = fs.readFileSync(path.join(SITE, 'dist', 'index.html'), 'utf8'); } catch { /* not built yet: wrangler says so */ }
  const bin = path.join(SITE, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  const child = spawn(process.execPath, [bin, 'dev', '--port', String(port), '--ip', '127.0.0.1', '--log-level', 'warn', '--show-interactive-dev-session=false', ...Object.entries(vars).map(([k, v]) => '--var=' + k + ':' + v)],
    { cwd: SITE, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' } });
  let log = '';
  child.stdout.on('data', d => { log += d; if (!quiet) process.stdout.write(d); });
  child.stderr.on('data', d => { log += d; if (!quiet) process.stderr.write(d); });
  const url = `http://127.0.0.1:${port}`;
  const t0 = Date.now();
  for (;;) {
    if (child.exitCode !== null) throw new Error('wrangler dev stopped:\n' + log);
    try { const r = await fetch(url + '/'); if (r.status === 200 && (own === null || (await r.text()) === own)) break; } catch { /* not up yet */ }
    if (Date.now() - t0 > 60000) { child.kill(); throw new Error('wrangler dev did not start in 60 s:\n' + log); }
    await new Promise(r => setTimeout(r, 300));
  }
  return {
    url, ws: url.replace('http', 'ws'), log: () => log, child,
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
