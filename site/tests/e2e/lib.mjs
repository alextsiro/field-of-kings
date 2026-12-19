// Shared pieces for the browser tests (Playwright): the built site on a local server, pages that collect every error,
// and code run inside the game's page.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { startServer } from '../serve.mjs';
import { build } from '../../build.mjs';
import { fromBrowser } from '../lib/cover.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DIST = path.join(here, '..', '..', 'dist');
export const OUT = path.join(here, '..', 'out');
export const BROWSERS = { chromium, firefox, webkit };

// Tests that need a real window (e2e perf, trouble.mjs hidden) choose the browser by platform: on Windows the installed
// Edge, as before (Smart App Control blocks Playwright's own full Chromium there); elsewhere Playwright's Chromium with a
// window, which on a Linux machine without a screen needs a virtual one (`xvfb-run -a node tests/e2e.mjs perf`).
export const ON_WINDOWS = process.platform === 'win32';
export const windowedName = () => ON_WINDOWS ? 'Edge' : 'Chromium';
export function launchWindowed(opts = {}) {
  return chromium.launch({ ...opts, headless: false, ...(ON_WINDOWS ? { channel: 'msedge' } : {}) });
}

// PERF_REPORT_ONLY=1 (set by .github/workflows/browser.yml): targets that measure the speed of the computer the test
// runs on (frames a second, milliseconds of work, load time) are printed but do not fail the run, because a shared
// cloud runner without a graphics card says nothing about a player's computer. Ignored on Windows: there they stay strict.
export const PERF_SOFT = !ON_WINDOWS && process.env.PERF_REPORT_ONLY === '1';

// Coverage (issue 3, npm run coverage): with COVERAGE=1 every Chromium page records which lines of the game's script and
// the room stand-in ran, and writes them to COVERAGE_DIR (default site/coverage/raw/browser) when the page, its context
// or its browser is closed. Off by default, so normal runs are not slowed. Other browsers have no such report.
export const COVERAGE = process.env.COVERAGE === '1';
const COVER_DIR = process.env.COVERAGE_DIR || path.join(here, '..', '..', 'coverage', 'raw', 'browser');
const covered = new Map();   // page -> its save function, while it records
let coverN = 0;
function beforeClose(obj, fn) {
  if (!obj || obj.__coverHook) return;
  obj.__coverHook = true;
  const close = obj.close.bind(obj);
  obj.close = async (...a) => { await fn(); return close(...a); };
}
export async function coverPage(page) {
  const context = page.context(), browser = context.browser();
  if (!COVERAGE || covered.has(page) || !browser || browser.browserType().name() !== 'chromium') return;
  await page.coverage.startJSCoverage({ resetOnNavigation: false });
  covered.set(page, async () => {
    covered.delete(page);
    try {
      const lines = fromBrowser(await page.coverage.stopJSCoverage());
      fs.mkdirSync(COVER_DIR, { recursive: true });
      fs.writeFileSync(path.join(COVER_DIR, `${process.pid}-${++coverN}.json`), JSON.stringify(lines));
    } catch (e) { console.log('        coverage of a page was lost: ' + e.message.split('\n')[0]); }
  });
  const save = p => covered.get(p)?.();
  beforeClose(page, () => save(page));
  beforeClose(context, () => Promise.all(context.pages().map(save)));
  beforeClose(browser, () => Promise.all(browser.contexts().flatMap(c => c.pages()).map(save)));
}

// Builds the page, then serves dist/ (with its _headers and brotli, as the site will) on 127.0.0.1.
export async function startSite(port = 8790) {
  const b = build();
  const server = await startServer(port, DIST);
  return { url: `http://localhost:${port}/`, version: b.version, views: () => server.views || 0, battles: () => (server.battles || []).slice(),
    close: () => new Promise(r => { server.closeAllConnections?.(); server.close(r); }) };
}

// A page that records every script error, console error and failed request, and every input event (for T6.2).
export async function newGamePage(context, url, { init } = {}) {
  const page = await context.newPage();
  await coverPage(page);
  const errors = [];
  page.on('pageerror', e => errors.push('page error: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('requestfailed', r => errors.push('request failed: ' + r.url() + ' ' + (r.failure()?.errorText || '')));
  page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
  await page.addInitScript(() => {
    window.__ev = [];
    for (const t of ['contextmenu', 'wheel', 'mousedown', 'keydown', 'keyup', 'dblclick', 'auxclick'])
      addEventListener(t, e => window.__ev.push(e), { capture: true, passive: true });
  });
  if (init) await page.addInitScript(init);
  if (url) await gotoGame(page, url);
  return { page, errors };
}

export async function gotoGame(page, url) {
  await page.goto(url);
  await page.waitForFunction(() => window.__stats && document.querySelector('#modeSeg button'), null, { timeout: 30000 });
}

// What the page itself caught: the game's error count and whether the site's Reload message showed.
export const pageHealth = page => page.evaluate(() => ({ errors: window.__stats.errors, lastError: window.__stats.lastError,
  errorBox: !!document.getElementById('siteError') }));

// From the main menu into a battle the way a player gets there. kind: classic, team, bots, ffa, or lesson.
export async function toBattle(page, kind) {
  if (kind === 'lesson') await page.click('#tutBtn');
  else {
    await page.click(`#modeSeg button[data-kind="${kind}"]`);
    await page.click('#startBtn');
    await page.click('#nextBtn');      // muster -> deploy
    await page.click('#readyBtn');     // deploy -> battle
  }
  await page.waitForFunction(() => started && !deploying, null, { timeout: 15000 });
  await page.evaluate(() => { countdown = 0; });
}

// The computer takes over every army and the battle is run to its end in steps of 1/30 s, a slice at a time.
export async function finishBattle(page, maxTime = 1500) {
  await page.evaluate(() => { humanArmies = () => []; });
  let r;
  for (let i = 0; i < 200; i++) {
    r = await page.evaluate(max => {
      const t0 = performance.now(); countdown = 0;
      while (!over && time < max && performance.now() - t0 < 1500) update(1 / 30);
      return { over, time, winner };
    }, maxTime);
    if (r.over || r.time >= maxTime) break;
  }
  return r;
}

// Frames in the next `ms` milliseconds, from the game's own window.__stats (ring of the last 600 frames).
export async function measureFrames(page, ms) {
  const f0 = await page.evaluate(() => window.__stats.frames);
  const t0 = Date.now();
  await page.waitForTimeout(ms);
  return page.evaluate(([f0, real]) => {
    // every frame counts for the rate; the percentiles use the last 600 (the size of the ring)
    const S = window.__stats, all = S.frames - f0, n = Math.min(all, 600), gaps = [], work = [];
    for (let k = 1; k <= n; k++) { const i = (S.frames - k) % 600; gaps.push(S.gaps[i]); work.push(S.work[i]); }
    gaps.sort((a, b) => a - b); work.sort((a, b) => a - b);
    const avg = a => a.reduce((s, v) => s + v, 0) / (a.length || 1), pct = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))] || 0;
    const r1 = v => Math.round(v * 10) / 10;
    return { frames: all, fps: r1(all / (real / 1000)), low1: r1(1000 / pct(gaps, 0.99)), gapAvg: r1(avg(gaps)), workAvg: r1(avg(work)), work99: r1(pct(work, 0.99)),
      updateMs: S.updateMs, renderMs: S.renderMs, dotZoom: S.dotZoom, zoom: S.zoom, units: S.units };
  }, [f0, Date.now() - t0]);
}

// An eight-army all-against-all battle of one nation on the large field, every army filled to its unit cap (72 units),
// the computer commanding all of them; then run `ahead` seconds of battle so the armies are in contact.
export async function bigBattle(page, ahead = 45) {
  return page.evaluate(ahead => {
    const fullSpec = A => {   // as tests/lib/harness.mjs: Historical pick, then cheap units up to the cap
      const fac = A.faction, R = ROSTER[fac], c = { ...presetFor(A, fac, 'Historical') }, budget = budgetOf(A, fac);
      const cost = () => R.reduce((t, e) => t + e.cost * (c[e.type] || 0), 0), units = () => R.reduce((t, e) => t + (c[e.type] || 0), 0);
      const cheap = R.reduce((b, e) => e.cost < b.cost ? e : b);
      for (let g = 0; units() < A.cap && g < 200; g++) {
        if (cost() + cheap.cost <= budget) { c[cheap.type] = (c[cheap.type] || 0) + 1; continue; }
        const dear = R.filter(e => c[e.type] > 0 && e.cost > cheap.cost).reduce((b, e) => !b || e.cost > b.cost ? e : b, null);
        if (!dear) break;
        c[dear.type]--;
      }
      return validateSpec(A, { faction: fac, f: 'line', c });
    };
    KIND = 'ffa';
    rules = { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 1 };
    LINEUP = { kind: 'ffa', map: 'crossroads', sw: 0, sl: Array.from({ length: 8 }, (_, i) => ({ k: i ? 'a' : 'h', team: i, fac: 'macedon', lvl: 'major', hc: 100, peer: 0 })) };
    const A = buildArmies(LINEUP, 0);
    startBattleN('solo', A, A.map(fullSpec));
    humanArmies = () => [];
    countdown = 0;
    while (time < ahead && !over) update(1 / 30);
    return { units: regs.length, armies: ARMIES.length, time, zoom: cam.z };
  }, ahead);
}

// Zoom fully in on the thickest part of the melee.
export const zoomOnMelee = page => page.evaluate(() => {
  let best = null, bn = -1;
  for (const r of regs) if (r.alive && r.engaged.length > bn) { bn = r.engaged.length; best = r; }
  if (best) { cam.x = flipped() ? WORLD.w - best.x : best.x; cam.y = flipped() ? WORLD.h - best.y : best.y; }
  cam.z = 3; clampCam();
  return { z: cam.z, engaged: bn };
});

export function writeOut(name, data) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 2));
}

// Collects results: check(cond, what) prints and counts; info(text) prints only.
export function reporter() {
  const fails = [], soft = [];
  return {
    fails, soft,
    check(cond, what) { console.log((cond ? '  pass  ' : '  FAIL  ') + what); if (!cond) fails.push(what); return cond; },
    // a target that depends on the computer's speed: strict, unless PERF_SOFT, when a miss is only reported
    perf(cond, what) {
      if (cond || !PERF_SOFT) return this.check(cond, what);
      console.log('  miss  ' + what + '  (speed target, reported only: PERF_REPORT_ONLY)'); soft.push(what); return cond;
    },
    info(text) { console.log('        ' + text); },
  };
}
