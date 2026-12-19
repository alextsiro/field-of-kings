// Online play on the website, end to end (step 2.5): real game pages in a window-less browser (Chromium unless
// --browser= names firefox or webkit), the relay under `wrangler dev`, the room stand-in in every page, friends joining
// only through the invite link.
//   node tests/online.mjs [duel] [team4] [team6] [ffa7] [team8] [takeback] [watch] [allyping] [clock] [public] [--obj] [--net=good|average|poor|bad|<TT3 settings>] [--host-net=good|same|...] [--seconds=40] [--fog] [--flood] [--headed] [--browser=chromium|firefox|webkit] [--port=8795]
// - duel:  the Classic duel (host, friend joins by link, muster, deploy, battle, friend concedes, rematch).
// - team4: 2 v 2 of four people; team6: 3 v 3 of six; team8: 4 v 4 of eight (lobby, places taken by link, muster,
//          battle, one team concedes, rematch for everyone).
// - ffa7:  all against all of seven people on the large Crossroads field (the same steps; every friend concedes).
// - takeback: 2 v 2; a friend's page closes mid-battle and a new page takes the army back by the invite link (D2).
// - watch: team8 with a ninth page watching from the lobby and a tenth that starts watching mid-battle (D10): no place
//          taken, the lobby counts them, no fog, nothing to press, an order they send anyway is ignored, the same end and
//          report as the players, the rematch and the return to the lobby; the host's presence carries nothing of theirs
//          and its largest write is not larger than team8's (team8 always runs first); a watcher entry that never builds
//          the battle stops the re-sent start after about 15 s.
// - allyping: computer allies answer pings (D7). Solo 2 v 2: "Attack here" sends two units of the computer ally and the
//          toast "<army>: on our way" shows. Online 2 v 2 of host + computer against a friend + computer: the friend's
//          "Attack here" moves two units of the host's computer ally of the friend's team (the friend's page shows the
//          toast), and the host's "Hold" makes its own computer ally hold.
// - clock: 2 v 2 with objectives off ended by the 8-minute clock (issue 20): the same clock end on every page, and the
//   battle report frozen at the end on every page while men still fall on the host's field behind the end screen (issue 67).
// - public: a public game (issue 29): the host's lobby has the Public game switch, off; switched on, a stranger's page with no
//   link finds the game under Find a game (host's name, mode, armies, free places, no game code), joins it and is seated; the
//   host's Remove sends the stranger back and keeps it out; the switch off takes the game off the list.
// --obj: objectives on in every game (by default the tests switch them off, as before issue 20 made them the new modes' default).
// team4 also tries the pause (D4): a friend pauses, every page stops and names them, another page resumes, a second
// pause ends by itself after 60 s, a third is refused; before that it checks the lobby line that the battle ends if the
// host leaves (D3) on every page, and that it fits at 1366 x 768 and 820 x 600. Every team game reports the host's largest presence.
// During each battle (TT4) it reads the host's page and friends' pages at the same moment and measures T4.1 (how far a
// friend draws a moving unit from where it is), T4.2 (largest move between two frames against the unit's top speed,
// and moves backwards), T4.3 (snapshot age), T4.4 (a friend's order: until the host has it, until the friend's unit
// turns), T4.6 (end screen and battle report on every page) and T4.7 (bytes a second into a friend's page).
// --net sets the bad-connection settings (TT3) of every friend's page: one of the plan's four connections (default good)
// or TT3 settings; the host's page is on the good connection unless --host-net names another (or "same").
// --port=N: the relay's first port (default 8795; the next free one is taken if it is busy).
// Builds a test build first and the normal build again at the end. Writes tests/out/online.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as playwright from 'playwright';
import { build } from '../build.mjs';
import { startRelay } from './lib/relay.mjs';
import { coverPage } from './e2e/lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
// the plan's four connections (T4), each page's own line, each way; or any TT3 setting
const NETS = { good: 'delay:20', average: 'delay:80,jitter:20', poor: 'delay:200,jitter:60,stall:1/30', bad: 'delay:400,jitter:100,stall:2/20' };
const NET_NAME = opt('net', 'good');
const NET = NETS[NET_NAME] || NET_NAME;
// the host's own line (default good): the named connection is the friends' line; --host-net=same puts the host on it too
const HOST_NET_NAME = opt('host-net', 'good');
const HOST_NET = HOST_NET_NAME === 'same' ? NET : NETS[HOST_NET_NAME] || HOST_NET_NAME;
// targets by connection: T4.1 median map units, T4.3 how far the friend's newest news is behind the host's battle, for 95 in 100 (null: no target, only "playable")
const TARGET = { good: { t41: 15, t43: 250 }, average: { t41: 15, t43: 350 }, poor: { t41: 40, t43: 600 }, bad: { t41: null, t43: null } }[NET_NAME] || { t41: 15, t43: 250 };
const SECONDS = Number(opt('seconds', 40));
const BROWSER = opt('browser', 'chromium');
if (!['chromium', 'firefox', 'webkit'].includes(BROWSER)) { console.error(`--browser=${BROWSER}: chromium, firefox or webkit`); process.exit(2); }
// --fog: the host turns on fog of war before hosting (every friend's page then draws its own fog)
// --wait=K: the upper bounds of the waits for many pages at once (muster to battle, the join list, the seat) times K; 3 in
// WebKit, which runs about 2 frames a second per page with seven or eight pages on GitHub's runner (issue 68). Only how
// long the test waits grows: every outcome checked stays the same.
const WAIT_K = Math.max(1, Number(opt('wait', BROWSER === 'webkit' ? 3 : 1)) || 1);
const FOG = args.includes('--fog');
// --flood: the host picks the fast flood before hosting (rules travel to every page)
const FLOOD = args.includes('--flood');
// objectives: off unless --obj (the new modes turn them on by default since issue 20; the tests keep the conditions they were made for)
const OBJ = args.includes('--obj');
async function setObj(page) {
  const b = page.locator(`#objSeg button[data-obj="${OBJ ? 1 : 0}"]`);
  if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click();
}
async function fogOn(host) {
  await setObj(host);
  if (FLOOD) await host.locator('#floodSeg button[data-fl="3"]').click();
  if (!FOG) return;
  const b = host.locator('#exSeg button[data-ex="2"]');
  if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click();
}
const which = args.filter(a => !a.startsWith('--'));
const want = s => !which.length || which.includes(s);
const out = { browser: BROWSER, net: NET, hostNet: HOST_NET, seconds: SECONDS, scenarios: {} };
let failed = 0;
const check = (scn, ok, text, data) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${scn}  ${text}`);
  if (!ok) failed++;
  if (!ok && data !== undefined) { let j; try { j = JSON.stringify(data); } catch { j = String(data); } console.log(`      ${scn}  details: ${String(j).slice(0, 3000)}`); }   // in the log too, since a crashed run writes no out file
  (out.scenarios[scn] ||= []).push({ ok, text, ...(data !== undefined ? { data } : {}) });
  lastCheck[scn] = text;
};
// the last check printed in each game, so a game that stops on a script error says where it was (issue 68)
const lastCheck = {};
// pages the browser lost: a page crash, or a page closed that the test did not close (issue 68); printed at once and
// named in game()'s FAIL
const lost = [];
const t00 = Date.now();
const lose = (page, what) => {
  const e = `${page.__name} (${page.__nick}) ${what} at ${((Date.now() - t00) / 1000).toFixed(1)} s`;
  lost.push(e); console.log(`LOST  ${e}`);
};
// PERF_REPORT_ONLY=1 (browser.yml on GitHub's Linux runner; ignored on Windows): the timing targets that measure how fast
// this one computer runs every player's page at once (T4.1, T4.2's jumps, T4.3, T4.4, T4.7, how soon a pause shows) are
// printed as MISS without failing the run; a shared 4-core runner holding up to eight pages says nothing about players
// each on their own computer. Moves backwards (T4.2) and every outcome (who wins, reports, names, errors) stay strict.
const SPEED_SOFT = process.platform !== 'win32' && process.env.PERF_REPORT_ONLY === '1';
let speedMisses = 0;
const speed = (scn, ok, text, data) => {
  if (ok || !SPEED_SOFT) return check(scn, ok, text, data);
  console.log(`MISS  ${scn}  ${text}  (timing target, reported only: PERF_REPORT_ONLY)`); speedMisses++;
  (out.scenarios[scn] ||= []).push({ ok: null, speedMiss: true, text, ...(data !== undefined ? { data } : {}) });
};
const note = (scn, text, data) => { console.log(`      ${scn}  ${text}`); (out.scenarios[scn] ||= []).push({ note: text, ...(data !== undefined ? { data } : {}) }); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pct = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const r1 = x => x == null ? null : Math.round(x * 10) / 10;

let relay, browser;
const pages = [];
let opened = 0;

// ---------- pages ----------
async function open(hash = '', net = hash ? NET : HOST_NET) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.__name = 'page ' + (++opened); page.__nick = 'Player ' + (pages.length + 1);
  const shut = ctx.close.bind(ctx);
  ctx.close = (...a) => { page.__closing = true; return shut(...a); };   // closed by the test: not a lost page
  page.on('crash', () => lose(page, 'crashed (the browser\'s page process died)'));
  page.on('close', () => { if (!page.__closing) lose(page, 'closed without the test closing it'); });
  await coverPage(page);   // only with COVERAGE=1 (npm run coverage)
  page.errors = [];
  page.battles = [];   // issue 130: the battle counts this page sent (POST /b?<key>)
  page.on('request', r => { const u = new URL(r.url()); if (u.pathname === '/b') page.battles.push(r.method() + ' ' + u.search.slice(1) + (r.postData() ? ' with a body' : '')); });
  page.on('pageerror', e => page.errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); });
  await page.goto(relay.url + '/?net=' + net + (hash ? '#' + hash : ''));
  await page.waitForFunction(() => typeof net === 'object' && !!net.room, null, { timeout: 15000 });
  await page.fill('#nickIn', 'Player ' + (pages.length + 1));   // a name is asked for before hosting or joining
  pages.push(page);
  return page;
}
const E = (page, fn, arg) => page.evaluate(fn, arg);
// the host's whole presence after each write, in bytes (the room refuses one over 4,096)
const PRESENCE_METER = () => {
  const r = net.room, write = r.presence.bind(r), cur = {}, enc = new TextEncoder();
  window.__pmax = 0;
  r.presence = patch => {
    for (const k in patch) { if (patch[k] === null || patch[k] === undefined) delete cur[k]; else cur[k] = patch[k]; }
    const n = enc.encode(JSON.stringify(cur)).length;
    if (n > window.__pmax) window.__pmax = n;
    return write(patch);
  };
};
const roomOf = link => link.slice(link.indexOf('#') + 1);

// muster and deploy with the defaults, until the battle runs; gives the milliseconds it took (at least 1), or 0
async function toBattle(page, round = 1) {
  const t0 = Date.now();
  while (Date.now() - t0 < 30000 * WAIT_K) {
    const st = await E(page, () => {
      const vis = id => !document.getElementById(id).classList.contains('hidden');
      if (vis('setup')) document.getElementById('nextBtn').click();
      else if (vis('deploy') && !document.getElementById('readyBtn').disabled) document.getElementById('readyBtn').click();
      return { s: net.state, started, round: net.round };
    });
    if (st.s === 'playing' && st.started && st.round >= round) return Math.max(1, Date.now() - t0);
    await sleep(250);
  }
  return false;
}
const waitFor = (page, fn, arg, ms = 20000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
// a friend's page opened from the invite link takes the first open place; gives '' when seated, or what went wrong
async function seat(f, i) {
  if (!await waitFor(f, () => !!document.querySelector('#mp [data-slot]'), null, 10000 * WAIT_K)) return `friend ${i} sees an open place`;
  const btn = f.locator('#mp [data-slot]').first();
  try { await btn.waitFor({ state: 'visible', timeout: 10000 * WAIT_K }); await btn.click({ timeout: 10000 * WAIT_K }); }
  catch (e) {
    const why = await E(f, () => { const b = document.querySelector('#mp [data-slot]'), r = b && b.getBoundingClientRect(); const vis = id => { const e = document.getElementById(id); return !!e && !e.classList.contains('hidden'); };
      return { state: net.state, intro: vis('intro'), mp: vis('mp'), box: r && [r.x, r.y, r.width, r.height].map(Math.round), n: document.querySelectorAll('#mp [data-slot]').length }; }).catch(() => null);
    return `friend ${i} can click an open place (${String(e.message).split('\n')[0]}; ${JSON.stringify(why)})`;
  }
  if (!await waitFor(f, () => net.state === 'lobby', null, 10000 * WAIT_K)) return `friend ${i} is seated`;
  return '';
}

// ---------- what a friend sees (TT4) ----------
// a recorder in the friend's page, one sample per drawn frame: snapshot age, largest move against top speed, moves backwards
const RECORDER = () => {
  const R = window.__rec = { frames: 0, ages: [], worst: 0, jumps: 0, back: 0, backs: [], red: 0, yellow: 0, slowText: 0, prev: new Map(), t: performance.now(), bytesIn: [], moves: 0, measured: 0 };
  let lastB = 0;
  (function loop() {
    const now = performance.now(), dt = (now - R.t) / 1000; R.t = now;
    if (started && !over && countdown === 0) {
      R.frames++;
      const dot = document.getElementById('netDot').className; if (dot === 'bad') R.red++; else if (dot === 'slow') R.yellow++;   // the connection sign (step 3.6)
      if (/slow/.test(document.getElementById('speed').textContent)) R.slowText++;
      if (window.__stats.snapAge != null) R.ages.push(window.__stats.snapAge);
      if (now - lastB > 1000) { lastB = now; R.bytesIn.push(window.__stats.bytesIn); }
      for (const r of regs) {
        if (!r.alive || r.wait) { R.prev.delete(r.id); continue; }
        const p = R.prev.get(r.id);
        let proj = 0;
        if (p && dt > 0 && dt < 0.25) {
          R.measured++;
          const dx = r.x - p.x, dy = r.y - p.y, d = Math.hypot(dx, dy);
          const ratio = d / Math.max(r.t.speed * 1.6 * 1.25 * dt, 1e-6);   // a charge with a King's boost is the fastest a unit goes
          if (ratio > R.worst) { R.worst = ratio; R.worstAt = { id: r.id, d: +d.toFixed(1), dt: Math.round(dt * 1000), speed: r.t.speed, o: Math.round(Math.hypot(r.ox || 0, r.oy || 0)), v: Math.round(Math.hypot(r.vx || 0, r.vy || 0)), age: window.__stats.snapAge, mine: mine(r) }; }
          if (ratio > 3 && d > 1) R.jumps++;
          if (d > 0.5) R.moves++;
          proj = (dx * Math.cos(r.a) + dy * Math.sin(r.a)) / Math.max(dt, 1e-6);
          if (!r.flee && !r.engFlag && p.proj > 5 && proj < -5) { R.back++; if (R.backs.length < 6) R.backs.push({ id: r.id, mine: mine(r), was: Math.round(p.proj), now: Math.round(proj), dt: Math.round(dt * 1000), a: +(r.a - p.a).toFixed(2), o: Math.round(Math.hypot(r.ox || 0, r.oy || 0)), v: Math.round(Math.hypot(r.vx || 0, r.vy || 0)), hFlee: !!r.hFlee, order: r.orderUntil > now }); }
        }
        R.prev.set(r.id, { x: r.x, y: r.y, a: r.a, proj });
      }
    }
    requestAnimationFrame(loop);
  })();
};
const TRUTH = () => ({ t: time, u: regs.filter(r => r.alive && !r.wait).map(r => [r.id, r.x, r.y, r.spd || 0]) });
const DRAWN = () => ({ hT: net.hT, u: regs.map(r => [r.id, r.x, r.y]) });

async function watch(scn, host, friends, seconds) {
  for (const f of friends) await E(f, RECORDER);
  const lag = [], age = [];   // age: the host's battle time now minus that of the newest news on the friend's page, in ms
  const t0 = Date.now();
  while (Date.now() - t0 < seconds * 1000) {
    const [truth, ...drawn] = await Promise.all([E(host, TRUTH), ...friends.map(f => E(f, DRAWN))]);
    for (const d of drawn) {
      if (d.hT != null) age.push(Math.max(0, Math.round((truth.t - d.hT) * 1000)));
      const m = new Map(d.u.map(e => [e[0], e]));
      for (const [id, x, y, spd] of truth.u) if (spd > 5 && m.has(id)) { const e = m.get(id); lag.push(Math.hypot(e[1] - x, e[2] - y)); }
    }
    await sleep(250);
  }
  const recs = await Promise.all(friends.map(f => E(f, () => { const R = window.__rec; return { frames: R.frames, ages: R.ages, worst: R.worst, worstAt: R.worstAt, red: R.red, yellow: R.yellow, slowText: R.slowText, jumps: R.jumps, back: R.back, backs: R.backs, bytesIn: R.bytesIn }; })));
  const gaps = recs.flatMap(r => r.ages), ages = age, bytes = recs.flatMap(r => r.bytesIn.slice(2));
  const R = {
    t41: { samples: lag.length, median: r1(pct(lag, 0.5)), p95: r1(pct(lag, 0.95)), max: r1(lag.reduce((m, d) => d > m ? d : m, 0)) },
    t42: { frames: recs.reduce((s, r) => s + r.frames, 0), worstRatio: r1(Math.max(...recs.map(r => r.worst))), over3: recs.reduce((s, r) => s + r.jumps, 0), backwards: recs.reduce((s, r) => s + r.back, 0), backs: recs.flatMap(r => r.backs), worstAt: recs.map(r => r.worstAt) },
    t43: { samples: ages.length, median: pct(ages, 0.5), p95: pct(ages, 0.95), max: ages.reduce((m, d) => d > m ? d : m, 0),
      sinceArrival: { median: pct(gaps, 0.5), p95: pct(gaps, 0.95), max: gaps.reduce((m, d) => d > m ? d : m, 0) } },
    sign: { frames: recs.reduce((s, r) => s + r.frames, 0), yellow: recs.reduce((s, r) => s + r.yellow, 0), red: recs.reduce((s, r) => s + r.red, 0), slowText: recs.reduce((s, r) => s + r.slowText, 0) },
    t47: { medianBytesPerSecond: pct(bytes, 0.5), maxBytesPerSecond: bytes.reduce((m, d) => d > m ? d : m, 0) },
  };
  // T4.3 must not grow: the last quarter of the watch against the first
  const q = Math.max(1, Math.floor(ages.length / 4)), mean = a => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
  R.t43.firstQuarter = Math.round(mean(ages.slice(0, q))); R.t43.lastQuarter = Math.round(mean(ages.slice(-q)));
  const growing = R.t43.lastQuarter > R.t43.firstQuarter * 1.5 + 100;
  const T = TARGET;
  speed(scn, R.t41.median != null && (T.t41 == null || R.t41.median <= T.t41), `T4.1 a moving unit drawn ${R.t41.median} map units from its place (median; 1 in 20 ${R.t41.p95}, worst ${R.t41.max}; target ${T.t41 == null ? 'playable' : 'median ' + T.t41 + ' or less'})`, R.t41);
  check(scn, R.t42.backwards === 0, `T4.2 moves backwards between frames: ${R.t42.backwards} in ${R.t42.frames} frames (target none)`, R.t42);
  speed(scn, R.t42.over3 === 0 && R.t42.backwards === 0, `T4.2 largest move between frames ${R.t42.worstRatio} times top speed; ${R.t42.over3} moves over 3 times, ${R.t42.backwards} backwards, in ${R.t42.frames} frames (target none)`, R.t42);
  speed(scn, R.t43.p95 != null && (T.t43 == null || R.t43.p95 < T.t43) && !growing, `T4.3 newest news on a friend's page ${R.t43.median} ms behind the host's battle (median, ${R.t43.p95} ms for 95 in 100, ${R.t43.max} worst; time since a snapshot arrived ${R.t43.sinceArrival.median} median, ${R.t43.sinceArrival.p95} for 95 in 100; ${R.t43.firstQuarter} ms on average in the first quarter of the watch, ${R.t43.lastQuarter} in the last; target ${T.t43 == null ? '' : '95 in 100 under ' + T.t43 + ', '}not growing)`, R.t43);
  const sg = R.sign, share = x => (100 * x / Math.max(1, sg.frames)).toFixed(1) + '%';
  if (T.t41 == null) check(scn, sg.red > 0, `T4.1 on a bad line the connection sign shows red (red in ${share(sg.red)} of frames, yellow ${share(sg.yellow)}, "Connection is slow" ${share(sg.slowText)})`, sg);
  else note(scn, `connection sign: yellow in ${share(sg.yellow)} of frames, red ${share(sg.red)}, "Connection is slow" ${share(sg.slowText)}`);
  speed(scn, R.t47.maxBytesPerSecond <= 40000, `T4.7 into a friend's page ${R.t47.medianBytesPerSecond} bytes a second (median), ${R.t47.maxBytesPerSecond} at most (target 40,000)`, R.t47);
  return R;
}

// T4.4: a friend orders one of their units to a point off to its side
async function orderTest(scn, host, friend) {
  const o = await E(friend, () => {
    const u = regs.find(r => mine(r) && r.alive && !r.flee && !r.wait && !r.engFlag && !(r.t && r.t.bodyguard));
    if (!u) return null;
    const side = u.a + Math.PI / 2, tx = Math.round(u.x + 160 * Math.cos(side)), ty = Math.round(u.y + 160 * Math.sin(side));
    const a0 = u.a;
    window.__ord = { id: u.id, tx, ty, a0, t0: Date.now(), turned: 0 };
    (function poll() {
      const O = window.__ord, r = byId.get(O.id);
      if (!O.turned && r && Math.abs(angDiff(r.a, O.a0)) > 0.05) O.turned = Date.now();
      if (!O.turned) requestAnimationFrame(poll);
    })();
    u.tx = tx; u.ty = ty; u.target = null; u.tfacing = null; u.hold = false;
    sendOrder(u);
    return { id: u.id, tx, ty, t0: window.__ord.t0 };
  });
  if (!o) { note(scn, 'T4.4 no free unit to order'); return; }
  const hostAt = await host.waitForFunction(o => { const r = byId.get(o.id); return r && Math.abs(r.tx - o.tx) < 2 && Math.abs(r.ty - o.ty) < 2 ? Date.now() : 0; }, o, { timeout: 5000, polling: 'raf' })
    .then(h => h.jsonValue(), () => 0);
  await sleep(2000);
  const turned = await E(friend, () => window.__ord.turned);
  const hostMs = hostAt ? hostAt - o.t0 : null, turnMs = turned ? turned - o.t0 : null;
  const delay = Number((/delay:(\d+)/.exec(NET) || [])[1] || 0);
  speed(scn, hostMs != null && turnMs != null && turnMs <= 2 * delay + 200,
    `T4.4 a friend's order reached the host in ${hostMs} ms; the unit turned on the friend's page after ${turnMs} ms (target ${2 * delay + 200})`, { hostMs, turnMs });
}

// issue 27: in all against all every page's view is turned so its own army starts at the bottom facing up; the field
// is drawn with that turn (the transform the ground is drawn with is read back), and a ping (Alt-click) and a right-drag
// line made on the screen straight ahead of the army land straight ahead of it in the world, on every page: the host
// receives each friend's ping in its presence at that point and moves the unit to that line
async function turnedViewTest(S, host, friends) {
  const all = [host, ...friends], rows = [];
  for (const [i, p] of all.entries()) {
    const v = await E(p, () => new Promise(res => {
      const A = ARMIES[myArmy], d = ctx.drawImage;
      ctx.drawImage = function (img, ...a) { if (img === bg) window.__bgT = ctx.getTransform(); return d.call(this, img, ...a); };
      requestAnimationFrame(() => requestAnimationFrame(() => {
        ctx.drawImage = d;
        const z = cam.z, [ax, ay] = toScreen(A.ox, A.oy), [bx, by] = toScreen(A.ox + A.fwd[0] * 100, A.oy + A.fwd[1] * 100), [cx, cy] = toScreen(WORLD.w / 2, WORLD.h / 2);
        const M = window.__bgT, mx = (M.a * A.ox + M.c * A.oy + M.e) / DPR, my = (M.b * A.ox + M.d * A.oy + M.f) / DPR;
        res({ facing: Math.round(A.facing * 180 / Math.PI), ux: (bx - ax) / (100 * z), uy: (by - ay) / (100 * z), below: (ay - cy) / z, side: Math.abs(ax - cx) / z, drawn: Math.hypot(mx - ax, my - ay),
          sx: Math.round(ax), sy: Math.round(ay), W, H });
      }));
    }));
    rows.push(v);
  }
  const ok = v => Math.abs(v.ux) < 0.01 && Math.abs(v.uy + 1) < 0.01 && v.below > 300 && v.side < 1 && v.drawn < 0.5;
  const shown = v => Math.abs(v.sx - v.W / 2) < 40 && v.sy > v.H / 2 && v.sy < v.H - 20;
  check(S, rows.every(shown), `on every page the battle opens with the army's front centre on screen, centred and in the lower half (${rows.map(v => v.sx + ',' + v.sy).join(' ')})`, rows);
  check(S, rows.every(ok) && new Set(rows.map(v => v.facing)).size === all.length,
    `on every page (${all.length} starts, facings ${rows.map(v => v.facing).join(', ')} degrees) the own army stands below the field's centre (${rows.map(v => Math.round(v.below)).join(', ')}) and faces straight up the screen; the field is drawn turned the same way`, rows);
  const pings = [], lines = [], own = [];
  for (const [i, p] of all.entries()) {
    // the camera on one of the army's units, that unit alone selected
    const u = await E(p, () => {
      const A = ARMIES[myArmy], r = regs.find(r => mine(r) && r.alive && !r.flee && !r.wait && !r.hero && !r.engFlag);
      [cam.x, cam.y] = w2v(r.x, r.y); cam.z = 1; clampCam(); selected.clear(); selected.add(r);
      const [sx, sy] = toScreen(r.x, r.y);
      return { id: r.id, x: r.x, y: r.y, fx: A.fwd[0], fy: A.fwd[1], facing: A.facing, sx, sy, z: cam.z, seq: net.pingSeq || 0 };
    });
    await p.keyboard.down('Alt'); await p.mouse.click(u.sx, u.sy - 120); await p.keyboard.up('Alt');
    own.push(await E(p, () => { const q = pings[pings.length - 1]; return q ? [q.x, q.y] : null; }));
    pings.push({ i, peer: await E(p, () => myPeer()), want: [u.x + u.fx * 120 / u.z, u.y + u.fy * 120 / u.z], seq: u.seq + 1 });
    await p.mouse.move(u.sx, u.sy - 100); await p.mouse.down({ button: 'right' });
    await p.mouse.move(u.sx, u.sy - 180, { steps: 8 }); await p.mouse.up({ button: 'right' });
    lines.push({ i, id: u.id, want: [u.x + u.fx * 100 / u.z, u.y + u.fy * 100 / u.z], facing: u.facing });
  }
  await sleep(1500);
  const got = await E(host, P => {
    const peers = net.room.peers();
    return P.map(q => { if (q.i === 0) return null; const x = peers.find(e => e.peer === q.peer), pg = x && x.presence.pg; return pg && pg[0] === q.seq ? [pg[1], pg[2]] : 'missing'; });
  }, pings);
  const pOk = pings.map((q, k) => {
    const a = own[k], b = got[k];
    return !!a && Math.hypot(a[0] - q.want[0], a[1] - q.want[1]) < 2 && (k === 0 || (Array.isArray(b) && Math.hypot(b[0] - q.want[0], b[1] - q.want[1]) < 2));
  });
  check(S, pOk.every(Boolean), `an Alt-click 120 px above a unit pings the point 120 / zoom straight ahead of the army on every page, and the host reads each friend's ping there (${pOk.filter(Boolean).length} of ${all.length})`,
    pings.map((q, k) => ({ want: q.want.map(Math.round), own: own[k], host: got[k] })));
  const at = await E(host, L => L.map(l => { const r = byId.get(l.id); return { tx: r.tx, ty: r.ty, f: r.tfacing }; }), lines);
  const lOk = lines.map((l, k) => Math.hypot(at[k].tx - l.want[0], at[k].ty - l.want[1]) < 3 && Math.abs(angDiffN(at[k].f, l.facing)) < 0.05);
  check(S, lOk.every(Boolean), `a right-drag up the screen from 100 px above a unit lines it up 100 / zoom straight ahead of its army, facing the army's way, on the host for every page's order (${lOk.filter(Boolean).length} of ${all.length})`,
    lines.map((l, k) => ({ want: l.want.map(Math.round), got: [Math.round(at[k].tx), Math.round(at[k].ty)], f: at[k].f, facing: l.facing })));
}
const angDiffN = (a, b) => { let d = (a || 0) - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

// issue 46: how each page keeps up, printed as a note: frames a second, battle and drawing ms a frame, snapshots a second
// and ms since the newest one (friends), and how far the page's newest news is behind the host's battle time
async function rates(S, label, host, friends) {
  const all = [host, ...friends];
  const r = await Promise.all(all.map(p => E(p, () => ({ fps: __stats.fps, up: __stats.updateMs, draw: __stats.renderMs, snaps: __stats.snaps, age: __stats.snapAge,
    t: time, hT: mode === 'guest' ? net.hT : null, vis: document.visibilityState, over, round: net.round, cd: net.cdReq || 0, mc: !!myConcede, paused }))));
  const ht = r[0].t;
  const row = (x, i) => `${i ? 'f' + i : 'host'} ${x.fps} fps, ${x.up}+${x.draw} ms` + (i ? `, ${x.snaps} snaps/s, age ${x.age} ms, behind ${x.hT == null ? '-' : Math.round((ht - x.hT) * 1000)} ms` : `, t ${Math.round(ht * 10) / 10} s`) + (x.vis !== 'visible' ? ' ' + x.vis : '');
  note(S, `${label}: ` + r.map(row).join(' | '), r);
  return r;
}
// a friend concedes (two clicks within 3 s); returns ms between the clicks and whether the page then counts as conceded
// The two clicks go to the button's place with the mouse, without Playwright's wait for a steady element before each:
// with seven or eight WebKit pages on GitHub's 4-core runner each such wait took over 3 s, so the second click armed the
// button again instead of conceding (issue 46). The first click still waits until the button can be clicked.
async function concedeBy(f) {
  const t0 = Date.now();
  const btn = f.locator('#concedeBtn');
  await btn.waitFor({ state: 'visible', timeout: 10000 });
  const b = await btn.boundingBox(), x = b.x + b.width - 8, y = b.y + b.height / 2;   // the button grows to the left when armed
  await f.mouse.click(x, y);
  const t1 = Date.now();
  await f.mouse.click(x, y);
  const t2 = Date.now();
  const st = await E(f, () => ({ mc: !!myConcede, cd: net.cdReq || 0, round: net.round, armed: concedeArmT }));
  return { first: t1 - t0, between: t2 - t1, ...st };
}

// T4.6: the end on every page
async function endTest(scn, host, friends) {
  const ok = await Promise.all([host, ...friends].map(p => waitFor(p, () => over && !document.getElementById('end').classList.contains('hidden'), null, 30000)));
  check(scn, ok.every(Boolean), `every page shows the end screen (${ok.filter(Boolean).length} of ${ok.length})`);
  if (!ok.every(Boolean)) {   // say why, then stop this game: nothing after it can pass
    await rates(scn, 'no end screen', host, friends);
    const h = await E(host, () => ARMIES.map(A => ({ id: A.id, team: A.team, owner: A.owner, conceded: !!A.conceded, up: regs.filter(r => r.army === A.id && r.alive && !r.flee && !r.wait).length })));
    note(scn, 'host armies: ' + h.map(a => `${a.id} team ${a.team} ${a.owner}${a.conceded ? ' conceded' : ''} ${a.up} up`).join(', '), h);
    return false;
  }
  await sleep(3000);   // the last snapshots and the report's final samples
  // Every page is read at the same moment. A page refreshes its report once a second of its own frames, which on GitHub's
  // shared runner (1-3 frames a second with many pages) can take many seconds, so the pages are read again every 0.5 s
  // for up to 30 s until one reading agrees; each check still needs every page to show exactly the same at that reading.
  const read = () => Promise.all([host, ...friends].map(p => E(p, () => ({ w: winner, lost: JSON.stringify(stats.lost), t: Math.round(time),
    report: ((document.getElementById('endReport') || {}).innerText || '').replace(/ \((you|your team)\)/g, '') }))));   // each page marks its own army "(you)" and team "(your team)"
  let ends, same = false, sameReport = false, reads = 0;
  for (const t0 = Date.now(); ;) {
    ends = await read(); reads++;
    same = ends.every(e => e.w === ends[0].w && e.lost === ends[0].lost);
    sameReport = ends.every(e => e.report === ends[0].report);
    if (same && sameReport || Date.now() - t0 > 30000) break;
    await sleep(500);
  }
  const h = ends[0], who = i => i ? 'page ' + i : 'host';
  if (reads > 1) note(scn, `T4.6 the pages agreed at reading ${reads} (one every 0.5 s after the first)`);
  check(scn, same, `T4.6 winner and men lost the same on every page (winner team ${h.w}, ${h.t} s)`, same ? undefined : ends.map(e => [e.w, e.lost, e.t]));
  if (!same) ends.forEach((e, i) => console.log(`      ${scn}  ${who(i)}: winner ${e.w}, men lost ${e.lost}, battle time ${e.t} s`));
  check(scn, sameReport && h.report.length > 20, `T4.6 the battle report is identical on every page, apart from "(you)" and "(your team)" (${h.report.length} characters)`,
    sameReport ? undefined : ends.map(e => e.report));
  if (!sameReport) ends.forEach((e, i) => console.log(`      ${scn}  ${who(i)} report: ${JSON.stringify(e.report)}`));
  return true;
}

// D4: pause in an online battle of the new modes
async function pauseTest(S, host, friends, ally, foe) {
  const all = [host, ...friends];
  const name = await E(foe, () => pref.nick);
  const pausedAt = () => Promise.all(all.map(p => p.waitForFunction(n => paused && pauseText() === 'Paused by ' + n ? Date.now() : 0, name, { timeout: 5000, polling: 'raf' }).then(h => h.jsonValue(), () => 0)));
  const goneOn = ms => Promise.all(all.map(p => p.waitForFunction(() => !paused ? Date.now() : 0, null, { timeout: ms, polling: 'raf' }).then(h => h.jsonValue(), () => 0)));
  const still = () => Promise.all(all.map(p => E(p, () => ({ t: time, h: hist.t.length, u: regs.filter(r => r.alive).map(r => [r.x, r.y]), btn: document.getElementById('pauseBtn').textContent }))));
  // 1. a friend of the other team pauses with Space: every page stops and names them
  let t0 = Date.now();
  await foe.keyboard.press('Space');
  let at = await pausedAt();
  const ms = at.map(t => t ? t - t0 : null);
  check(S, at.every(Boolean), `pause: a friend presses Space; every page shows that the battle is paused`);
  speed(S, at.every(Boolean) && Math.max(...ms) <= 500, `pause: a friend presses Space; every page shows "Paused by ${name}" after ${ms.join(', ')} ms (target 500 or less)`);
  const a = await still();
  await sleep(1500);
  const b = await still();
  const moved = a.map((x, i) => Math.max(0, ...x.u.map((u, k) => Math.hypot(u[0] - b[i].u[k][0], u[1] - b[i].u[k][1]))));
  check(S, a.every((x, i) => x.t === b[i].t && x.h === b[i].h) && moved.every(d => d === 0) && b.every(x => x.btn === 'Resume (Space)'),
    `pause: over 1.5 s battle time stands still on every page (${b.map(x => x.t).join(', ')} s), report samples too, units moved at most ${Math.max(...moved)} map units; the button reads "${b[0].btn}"`);
  const stepped = await E(host, () => { const t = time; step(0.05, 0.3); return time === t; });   // what the hidden page's timer calls
  check(S, stepped, 'pause: the host\'s step for a hidden page (hiddenTicker) does not move the battle');
  // 2. another page (an ally of the host) ends it with the button; friends' units must not jump
  for (const f of [ally, foe]) await E(f, () => Object.assign(window.__rec, { jumps: 0, back: 0, worst: 0, frames: 0, backs: [], moves: 0, measured: 0 }));
  // an order given during the pause: the unit marches once the battle goes on
  const ordered = await E(foe, () => {
    const u = regs.find(r => mine(r) && r.alive && !r.flee && !r.wait && !r.engFlag && !(r.t && r.t.bodyguard));
    if (u) { const sd = u.a + Math.PI / 2; u.tx = Math.round(u.x + 200 * Math.cos(sd)); u.ty = Math.round(u.y + 200 * Math.sin(sd)); u.target = null; u.tfacing = null; u.hold = false; sendOrder(u); }
    return u ? { id: u.id, tx: u.tx, ty: u.ty } : null;
  });
  await sleep(300);
  // drawn places on both friends' pages before the resume and 3 s after it, whatever their frame rate (issue 46): the
  // ordered unit must have marched toward its target, and no unit may have gone further than its top speed allows
  const PLACES = () => ({ hT: net.hT, u: regs.filter(r => r.alive && !r.wait && !r.ghost).map(r => [r.id, r.x, r.y, r.t.speed]) });
  const place0 = await Promise.all([ally, foe].map(f => E(f, PLACES)));
  const hT = await E(host, () => time);
  t0 = Date.now();
  await ally.click('#pauseBtn');
  at = await goneOn(5000);
  await rates(S, 'after the resume', host, friends);
  // watch for 3 s, and longer (up to 3 s times WAIT_K) until a friend's page has drawn a unit moving and the host's battle
  // has gone 2 s on: in WebKit the pages draw 2-3 frames a second on GitHub's runner (issue 68); what is checked is the same
  const tw = Date.now();
  await sleep(3000);
  let rec, hT2;
  for (;;) {
    rec = await Promise.all([ally, foe].map(f => E(f, () => ({ j: window.__rec.jumps, b: window.__rec.back, w: window.__rec.worst, f: window.__rec.frames, m: window.__rec.moves, n: window.__rec.measured }))));
    hT2 = await E(host, () => time);
    if ((rec.some(r => r.m > 0) && hT2 > hT + 2) || Date.now() - tw >= 3000 * WAIT_K) break;
    await sleep(250);
  }
  const watched = r1((Date.now() - tw) / 1000);
  const place1 = await Promise.all([ally, foe].map(f => E(f, PLACES)));
  hT2 = await E(host, () => time);
  // between the two reads a unit may cover at most a boosted charge's speed (1.6 x 1.25 x top speed) over the battle time
  // that passed (the host's, or the page's own news if more), plus 10 map units for prediction
  let worstOver = 0, worstUnit = null, orderedGain = null;
  for (const [k, a] of place0.entries()) {
    const b = place1[k], m = new Map(b.u.map(e => [e[0], e])), el = Math.max(hT2 - hT, (b.hT || 0) - (a.hT || 0), 0);
    for (const [id, x, y, sp] of a.u) {
      const e = m.get(id); if (!e) continue;
      const d = Math.hypot(e[1] - x, e[2] - y), lim = 1.6 * 1.25 * sp * el + 10;
      if (d / lim > worstOver) { worstOver = d / lim; worstUnit = { page: k ? 'foe' : 'ally', id, d: Math.round(d), lim: Math.round(lim) }; }
      if (k === 1 && ordered && id === ordered.id) orderedGain = Math.hypot(ordered.tx - x, ordered.ty - y) - Math.hypot(ordered.tx - e[1], ordered.ty - e[2]);
    }
  }
  check(S, orderedGain != null && orderedGain > 10 && worstOver <= 1,
    `pause: after the resume the unit ordered during the pause came ${orderedGain == null ? '-' : Math.round(orderedGain)} map units nearer its target on its friend's page (target over 10), and no unit on the two friends' pages moved further than its top speed allows over ${r1(hT2 - hT)} s of battle (worst ${worstUnit ? worstUnit.d + ' of ' + worstUnit.lim : '-'} map units)`, { orderedGain, worstUnit });
  check(S, at.every(Boolean) && hT2 > hT + 2 && rec.every(r => r.j === 0 && r.b === 0 && r.f > 0) && rec.some(r => r.m > 0),
    `pause: another friend resumes with the button; every page goes on after ${at.map(t => t ? t - t0 : null).join(', ')} ms; in the next ${watched} s (3 s, up to ${3 * WAIT_K} s until a move is seen) friends' units moved at most ${Math.max(...rec.map(r => r.w)).toFixed(2)} times top speed between frames (${rec.reduce((s, r) => s + r.m, 0)} unit moves seen), ${rec.reduce((s, r) => s + r.j, 0)} jumps, ${rec.reduce((s, r) => s + r.b, 0)} backwards (target none)`);
  // 3. the same friend's second pause ends by itself after 60 s
  t0 = Date.now();
  await foe.keyboard.press('Space');
  at = await pausedAt();
  const p0 = Math.min(...at.filter(Boolean));
  at = await goneOn(70000);
  const lasted = at.map(t => t ? (t - p0) / 1000 : null);
  check(S, at.every(Boolean) && lasted.every(x => x >= 59 && x <= 62), `pause: a second pause ends by itself after ${lasted.map(x => x && x.toFixed(1)).join(', ')} s on the pages (target 60)`);
  // 4. a third is refused, with a message on the friend's page
  await sleep(500);
  await foe.keyboard.press('Space');
  await sleep(1500);
  const third = await Promise.all(all.map(p => E(p, () => paused)));
  const msg = await E(foe, () => document.getElementById('toasts').textContent);
  check(S, third.every(x => !x) && /used both your pauses/.test(msg), `pause: a third pause by the same friend is refused (paused on ${third.filter(Boolean).length} pages; message "${/used both your pauses/.test(msg) ? 'You have used both your pauses in this battle.' : msg}")`);
  // 5. a third request written straight into the friend's presence, past its own count: the host must ignore it
  await E(foe, () => { net.pzSeq++; net.pzReq = [net.round, net.pzSeq, 1]; setPresence({ g: guestNG() }); });
  await sleep(1500);
  const forced = await Promise.all(all.map(p => E(p, () => paused)));
  const used = await E(host, () => net.pzUsed.slice());
  check(S, forced.every(x => !x), `pause: a third request written straight into the friend's presence is ignored by the host (paused on ${forced.filter(Boolean).length} pages; pauses used per army ${JSON.stringify(used)})`);
}

async function noErrors(scn, list) {
  const errs = list.flatMap((p, i) => p.errors.map(e => `page ${i}: ${e}`));
  check(scn, errs.length === 0, `no script errors on any page (${errs.length})`, errs.length ? errs.slice(0, 5) : undefined);
}

// ---------- the Classic duel ----------
async function duel() {
  const S = 'duel';
  console.log(`\n${S}: Classic duel, friend's line ${NET}, host's ${HOST_NET}`);
  const host = await open();
  const note0 = await E(host, () => document.getElementById('mpNote').textContent);
  check(S, note0 === 'Online play: host a game and send your friends the link.', `the note under the buttons: "${note0}"`);
  await host.click('#modeSeg button[data-kind="classic"]');
  await fogOn(host);
  await host.click('#hostBtn');
  const link = await host.inputValue('#mpLinkTxt');
  const hostUrl = await E(host, () => location.href);
  check(S, /#[A-Z2-9]{6}$/.test(link) && hostUrl.endsWith(link.slice(link.indexOf('#'))), `hosting shows the invite link ${link.replace(relay.url, '')}, and the host's address has it too`);
  await host.click('#mpCopy');
  check(S, await waitFor(host, () => document.getElementById('mpCopy').textContent === 'Copied', null, 3000), 'the Copy button copies it');   // the clipboard answers later

  const friend = await open(roomOf(link));
  const listed = await waitFor(friend, () => net.state === 'browsing' && !!document.querySelector('#mp [data-code]'), null, 10000);
  check(S, listed, 'a page opened from the link goes straight to the room\'s games and lists the host\'s');
  await friend.click('#mp [data-code]');
  const both = await Promise.all([toBattle(host), toBattle(friend)]);
  check(S, both.every(Boolean), 'both pages muster, deploy and start the battle');
  if (!both.every(Boolean)) return;
  await Promise.all([host, friend].map(p => waitFor(p, () => countdown === 0)));
  await orderTest(S, host, friend);
  await watch(S, host, [friend], SECONDS);
  await concedeBy(friend);
  await endTest(S, host, [friend]);
  await Promise.all([host.click('#rematchBtn'), friend.click('#rematchBtn')]);
  const re = await Promise.all([toBattle(host, 2), toBattle(friend, 2)]);
  check(S, re.every(Boolean), 'the rematch starts on both pages (round 2)');
  const hud = await Promise.all([host, friend].map(p => E(p, () => document.getElementById('macName').textContent + ' / ' + document.getElementById('perName').textContent)));
  check(S, hud.every(h => /Player 1/.test(h) && /Player 2/.test(h)), `both players' names on both pages (${hud.join(' | ')})`);
  await noErrors(S, [host, friend]);
  for (const p of [host, friend]) { await p.context().close(); pages.splice(pages.indexOf(p), 1); }
}

// ---------- team battles of people only ----------
// kind 'team': size people a side; kind 'ffa': all against all of size people (each their own team)
// D3 (#35): every lobby page (host and friends) shows the line that the battle ends if the host leaves, and it fits
// without overflow at 1366 x 768 and in a narrow window (820 x 600; below 800 wide the site covers the page)
const HOST_LINE = "The host's page runs the battle: if the host leaves, it ends for everyone.";
async function hostNoteTest(S, host, friends) {
  const list = [host, ...friends];
  const shown = await Promise.all(list.map(p => waitFor(p, t => {
    const e = document.getElementById('hostNote');
    return !!e && e.textContent === t && e.getClientRects().length > 0 && !e.closest('.hidden');
  }, HOST_LINE, 5000)));
  check(S, shown.every(Boolean), `the host-leaves line shows in the lobby on the host's page and every friend's page (${shown.filter(Boolean).length} of ${list.length})`);
  const fits = [];
  for (const [w, h] of [[1366, 768], [820, 600]]) {
    for (const p of list) {
      await p.setViewportSize({ width: w, height: h });
      const r = await E(p, () => {
        const e = document.getElementById('hostNote'), card = e && e.closest('.card');
        if (!e || !card) return { ok: false };
        const a = e.getBoundingClientRect(), c = card.getBoundingClientRect();
        return { ok: e.scrollWidth <= e.clientWidth && a.left >= c.left - 0.5 && a.right <= c.right + 0.5 && a.right <= innerWidth && card.scrollWidth <= card.clientWidth,
          w: Math.round(a.width), lines: Math.round(a.height / (parseFloat(getComputedStyle(e).lineHeight) || 20)) };
      });
      fits.push({ w, h, ...r });
    }
  }
  for (const p of list) await p.setViewportSize({ width: 1280, height: 800 });
  const bad = fits.filter(f => !f.ok);
  check(S, !bad.length, `the line fits without overflow at 1366 x 768 and 820 x 600 on all ${list.length} pages` + (bad.length ? ` (${bad.length} overflow)` : ''), fits);
}

async function team(S, size, kind = 'team') {
  const n = kind === 'team' ? size * 2 : size;
  console.log(`\n${S}: ${kind === 'team' ? `${size} v ${size}` : `all against all, ${n} armies`}, all people, friends' lines ${NET}, host's ${HOST_NET}`);
  const host = await open();
  await E(host, PRESENCE_METER);
  await host.click(`#modeSeg button[data-kind="${kind}"]`);
  await fogOn(host);
  if (S === 'watch' && !FOG) { const b = host.locator('#exSeg button[data-ex="2"]'); if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click(); }   // fog on: the watcher must see past it
  await E(host, k => setLobbySize(k), size);
  await host.click('#hostBtn');
  const link = await host.inputValue('#mpLinkTxt');
  const friends = [];
  for (let i = 1; i < n; i++) {
    const f = await open(roomOf(link));
    const bad = await seat(f, i);
    if (bad) { check(S, false, bad); return; }
    friends.push(f);
  }
  const seated = await E(host, () => LINEUP.sl.filter(x => x.k === 'p').length);
  check(S, seated === n - 1, `${n - 1} friends took places through the link (${seated} seated)`);
  if (S === 'team4') await hostNoteTest(S, host, friends);
  const watchers = [], wPeers = [];
  if (S === 'watch') {
    const w = await open(roomOf(link));
    const offered = await waitFor(w, () => !!document.querySelector('#mp [data-watch]'), null, 10000);
    const noPlace = await E(w, () => !document.querySelector('#mp [data-slot]'));
    check(S, offered && noPlace, `a ninth page is offered "Watch" for the full lobby (no open place: ${noPlace})`);
    if (!offered) return;
    await w.click('#mp [data-watch]');
    const inLobby = await waitFor(w, () => net.state === 'lobby' && net.watch && !document.getElementById('intro').classList.contains('hidden'), null, 10000);
    watchers.push(w); wPeers.push(await E(w, () => myPeer()));
    const counted = await Promise.all([host, friends[0], w].map(p => waitFor(p, () => /1 person is watching/.test((document.getElementById('watchNote') || {}).textContent || ''), null, 10000)));
    const seated2 = await E(host, () => LINEUP.sl.filter(x => x.k === 'p').length);
    check(S, inLobby && counted.every(Boolean) && seated2 === n - 1, `the watcher waits in the lobby, the lobby says "1 person is watching" on the host's, a friend's and the watcher's page (${counted.filter(Boolean).length} of 3), ${seated2} friends still seated`);
  }
  await waitFor(host, () => !document.getElementById('mpBegin').disabled, null, 5000);
  await host.click('#mpBegin');
  const all = await Promise.all([host, ...friends, ...watchers].map(p => toBattle(p)));
  check(S, all.every(Boolean), `all ${n + watchers.length} pages muster, deploy and start the battle (${all.filter(Boolean).length})`);
  if (!all.every(Boolean)) return;
  await Promise.all([host, ...friends].map(p => waitFor(p, () => countdown === 0)));
  const teams = await Promise.all(friends.map(f => E(f, () => myTeam())));
  const hostTeam = await E(host, () => myTeam());
  const ally = friends.find((f, i) => teams[i] === hostTeam), foe = friends.find((f, i) => teams[i] !== hostTeam);
  if (FOG) {
    const fogs = await Promise.all([host, ...friends].map(p => E(p, () => ({ fog: ex(EX.fog), drawn: !!fogOn, hidden: regs.filter(r => r.alive && r.team !== myTeam() && !seen(r)).length }))));
    check(S, fogs.every(f => f.fog && f.drawn), `fog of war is on and drawn on every page (enemies hidden per page: ${fogs.map(f => f.hidden).join(', ')})`);
  }
  if (FLOOD) {
    const fl = await Promise.all([host, ...friends].map(p => E(p, () => rules.fl || 0)));
    check(S, fl.every(f => f === 3), `the fast flood is on every page (${fl.join(', ')})`);
  }
  const field = await E(host, () => ({ armies: ARMIES.length, units: regs.filter(r => !r.ghost).length, map: mapId, fs: FS }));
  note(S, `${field.armies} armies, ${field.units} units, map ${field.map}, field scale ${field.fs}`);
  await rates(S, 'battle start', host, friends);
  if (kind === 'ffa') await turnedViewTest(S, host, friends);
  await orderTest(S, host, foe);
  await watch(S, host, kind === 'ffa' ? friends.slice(0, 2) : [ally, foe].filter(Boolean), SECONDS);
  const largest = await E(host, () => window.__stats.bytesOut);
  note(S, `the host sent ${largest} bytes a second at the end of the watch`);
  if (S === 'watch') await watchTest(S, host, friends, watchers, wPeers, link);
  if (S === 'team4') await pauseTest(S, host, friends, ally, foe);
  const pmax = await E(host, () => window.__pmax);
  check(S, pmax > 0 && pmax < 4096, `the host's largest presence was ${pmax} bytes (limit 4,096)`);
  out.pmax = out.pmax || {}; out.pmax[S] = pmax;
  if (S === 'watch') {
    const gs = await E(host, () => JSON.stringify(net.gNow));
    check(S, wPeers.every(q => !gs.includes(q)) && !gs.includes('watch'), `the host's entry names no watcher (${gs.length} bytes)`);
    check(S, !!out.pmax.team8 && pmax <= out.pmax.team8, `the host's largest presence with watchers (${pmax} bytes) is not larger than in team8 without them, run just before (${out.pmax.team8} bytes)`);
  }
  // the other team concedes; the host's team wins
  await rates(S, 'before the concession', host, friends);
  const cds = [];
  for (const [i, f] of friends.entries()) if (teams[i] !== hostTeam) cds.push(await concedeBy(f));
  check(S, cds.every(c => c.mc), `every conceding friend's page has conceded after its two clicks (${cds.filter(c => c.mc).length} of ${cds.length}; ms to the first click and between the clicks: ${cds.map(c => c.first + '+' + c.between).join(', ')})`, cds);
  if (!cds.every(c => c.mc)) return;
  if (!await endTest(S, host, [...friends, ...watchers])) return;
  if (S === 'watch') {
    const wEnd = await Promise.all(watchers.map(w => E(w, () => ({ title: document.getElementById('endTitle').textContent, re: document.getElementById('rematchBtn').classList.contains('hidden'), m: match.me + match.foe + match.draw }))));
    check(S, wEnd.every(e => / win$|^A draw$/.test(e.title) && e.re && e.m === 0), `each watcher's end screen names the winner ("${wEnd.map(e => e.title).join('", "')}"), no Rematch button, no match score`);
  }
  await Promise.all([host, ...friends].map(p => p.click('#rematchBtn')));
  const re = await Promise.all([host, ...friends, ...watchers].map(p => toBattle(p, 2)));
  const st = re.every(Boolean) ? undefined : await Promise.all([host, ...friends].map(p => E(p, () => ({ s: net.state, started, round: net.round, ph: net.ph, over, re: net.wantRe,
    vis: ['setup', 'deploy', 'end', 'intro'].filter(id => !document.getElementById(id).classList.contains('hidden')), status: (document.getElementById('status') || {}).textContent }))));
  check(S, re.every(Boolean), `the rematch starts on all ${n + watchers.length} pages (round 2; ms per page: ${re.join(', ')}; limit ${30000 * WAIT_K})`, st);
  if (!re.every(Boolean)) return;
  // players' names: every page names every person's army with the name typed before hosting or joining
  const names = await Promise.all([host, ...friends, ...watchers].map(p => E(p, () => ARMIES.map(A => armyNick(A)))));
  const want = names[0].filter(Boolean).length;
  check(S, want === n && names.every(a => JSON.stringify(a) === JSON.stringify(names[0])), `every page shows the ${n} players' names (${names[0].join(', ')})`);
  // party play: after the battle the host takes everyone back to the lobby, friends keep their places, a new battle on another field
  for (const [i, f] of friends.entries()) if (teams[i] !== hostTeam) await concedeBy(f);
  const ended = await Promise.all([host, ...friends, ...watchers].map(p => waitFor(p, () => over && !document.getElementById('end').classList.contains('hidden'), null, 20000)));
  if (!ended.every(Boolean)) {
    const st2 = await Promise.all([host, ...friends, ...watchers].map(p => E(p, () => ({ s: net.state, over, round: net.round, watch: !!net.watch, t: Math.round(time), end: !document.getElementById('end').classList.contains('hidden') }))));
    check(S, false, 'the second battle ends on every page', st2.filter((x, i) => !ended[i])); return;
  }
  await waitFor(host, () => !document.getElementById('lobbyBtn').classList.contains('hidden'), null, 5000);
  await host.click('#lobbyBtn');
  const back = await Promise.all([host, ...friends, ...watchers].map(p => waitFor(p, () => net.state === 'lobby' && !document.getElementById('intro').classList.contains('hidden'), null, 10000)));
  const kept = await E(host, () => LINEUP.sl.filter(x => x.k === 'p').length);
  check(S, back.every(Boolean) && kept === n - 1, `back to the lobby on all ${n + watchers.length} pages, ${kept} friends still seated`);
  if (kind !== 'ffa') await host.click('#mapSeg button[data-map="river"]');
  await waitFor(host, () => !document.getElementById('mpBegin').disabled, null, 5000);
  await host.click('#mpBegin');
  const third = await Promise.all([host, ...friends, ...watchers].map(p => toBattle(p, 3)));
  const maps = await Promise.all([host, ...friends, ...watchers].map(p => E(p, () => mapId)));
  check(S, third.every(Boolean) && maps.every(m => m === maps[0]), `a new battle from the lobby starts on all ${n + watchers.length} pages (map ${maps[0]})`);
  // issue 130: only the host's page counts the battles (three started, the first two finished), friends and watchers none
  await sleep(500);
  const hb = host.battles.join(', '), k = 'online-' + kind, fb = [...friends, ...watchers].map(p => p.battles.length);
  check(S, hb === `POST started-${k}, POST finished-${k}, POST started-${k}, POST finished-${k}, POST started-${k}` && fb.every(x => x === 0),
    `battle counts: the host's page sent ${host.battles.length} (${hb}), friends' and watchers' pages ${fb.join(', ')}`);
  await noErrors(S, [host, ...friends, ...watchers]);
  for (const p of [host, ...friends, ...watchers]) { await p.context().close(); pages.splice(pages.indexOf(p), 1); }
}

// ---------- D10: watching without playing ----------
// in battle: the watcher from the lobby has no army and no fog and nothing to press; a second page starts watching
// mid-battle (the start goes out again for it); an order sent anyway from a watcher's page moves nothing
async function watchTest(S, host, friends, watchers, wPeers, link) {
  const w = watchers[0];
  const view = await E(w, () => ({ army: myArmy, fog: fogViewOn, unseen: regs.filter(r => r.alive && !seen(r)).length,
    pressed: ['concedeBtn', 'pauseBtn', 'chat', 'outBox'].filter(id => !document.getElementById(id).classList.contains('hidden')) }));
  const players = await Promise.all([host, ...friends].map(p => E(p, () => regs.filter(r => r.alive && r.team !== myTeam() && !seen(r)).length)));
  check(S, view.army === -1 && !view.fog && view.unseen === 0 && !view.pressed.length,
    `the watcher has no army, no fog (${view.unseen} units hidden; players' pages hide ${players.join(', ')}), and no Concede, Pause, quick messages or "army out" box (${view.pressed.join(', ') || 'none shown'})`);
  // a tenth page opens the link mid-battle and watches
  const pBefore = await E(host, () => window.__pmax);
  const late = await open(roomOf(link));
  const offered = await waitFor(late, () => !!document.querySelector('#mp [data-watch]'), null, 10000);
  if (offered) await late.click('#mp [data-watch]');
  const t0 = Date.now();
  const built = offered && await waitFor(late, () => net.state === 'playing' && started && myArmy === -1, null, 20000);
  const ms = Date.now() - t0;
  watchers.push(late); wPeers.push(await E(late, () => myPeer()));
  await sleep(3000);
  const pAfter = await E(host, () => window.__pmax), resent = await E(host, () => !!net.wWait);
  check(S, pAfter <= pBefore && !resent, `the host's largest presence did not grow while the start went out again for the late watcher (${pBefore} bytes before, ${pAfter} after; start sent: ${resent})`);
  const [hs, ls] = await Promise.all([host, late].map(p => E(p, () => ({ armies: ARMIES.length, units: regs.length, alive: regs.filter(r => r.alive && !r.flee).length, t: time }))));
  check(S, built && hs.armies === ls.armies && hs.units === ls.units && Math.abs(hs.t - ls.t) < 2,
    `a page that opens the link mid-battle watches it within ${ms} ms: ${ls.armies} armies, ${ls.units} units (host ${hs.units}), ${ls.alive} standing (host ${hs.alive}), time ${ls.t.toFixed(1)} s (host ${hs.t.toFixed(1)})`);
  // an order sent anyway, at a unit of a seated friend's army whose commander is a King (with an ability): once in the watcher's own entry,
  // once dressed as that friend's entry (with an ability, a concession and a pause); then the friend's own page sends the same order
  const tg = await E(host, () => {
    const A = ARMIES.find(B => LINEUP.sl[B.slot].k === 'p' && ABILITIES[B.hero]) || ARMIES.find(B => LINEUP.sl[B.slot].k === 'p');
    const r = regs.find(q => q.army === A.id && q.alive && !q.flee && !q.wait && !q.hero && !q.engFlag) || regs.find(q => q.army === A.id && q.alive && !q.flee && !q.wait && !q.hero);
    const h = regs.find(q => q.hero && q.army === A.id), foe = regs.find(q => q.team !== A.team && q.alive && !q.flee);
    return { slot: A.slot, id: r.id, tx: 37, ty: 41, t: foe.id, before: { tx: Math.round(r.tx), ty: Math.round(r.ty), target: r.target ? r.target.id : 0 }, abT: h ? h.abT || 0 : null, king: !!h && !!ABILITIES[A.hero] };
  });
  const fslots = await Promise.all(friends.map(f => E(f, () => net.slot)));
  const owner = friends[fslots.indexOf(tg.slot)];
  await E(w, u => {
    setPresence({ g: { ...watchG(), o: [[u.id, 999, u.tx, u.ty, null, u.t, 1, 0]] } });
    setTimeout(() => setPresence({ g: { ...watchG(), role: 'guest', slot: u.slot, o: [[u.id, 1000, u.tx, u.ty, null, u.t, 1, 0]], ab: 9, cd: net.round, pz: [net.round, 9, 1] } }), 700);
    setTimeout(() => setPresence({ g: watchG() }), 1800);
  }, tg);
  await sleep(2600);
  const after = await E(host, u => { const r = byId.get(u.id), A = ARMIES.find(B => B.slot === u.slot), h = regs.find(q => q.hero && q.army === A.id);
    return { tx: Math.round(r.tx), ty: Math.round(r.ty), target: r.target ? r.target.id : 0, abT: h ? h.abT || 0 : null, paused, standing: regs.filter(q => q.army === A.id && q.alive && !q.flee).length, seated: LINEUP.sl.filter(x => x.k === 'p').length }; }, tg);
  check(S, after.tx !== tg.tx && after.ty !== tg.ty && after.target !== tg.t && after.abT === tg.abT && tg.king && !after.paused && after.standing > 0 && after.seated === friends.length,
    `an order, the King's ability, a pause and a concession sent from a watcher's page (also dressed as the friend in place ${tg.slot}) are ignored by the host: the friend's unit ${tg.id} goes to ${after.tx}, ${after.ty}, target ${after.target} (before ${tg.before.tx}, ${tg.before.ty}, target ${tg.before.target}; sent ${tg.tx}, ${tg.ty}, target ${tg.t}); ability cooldown ${tg.abT} then ${after.abT}; paused ${after.paused}; ${after.seated} friends seated`);
  // control: the friend's own page sends the same order, and the host moves the unit
  const ctl = owner && await E(owner, u => { const r = byId.get(u.id); if (!r) return false; r.tx = 53; r.ty = 59; r.target = null; r.tfacing = null; sendOrder(r); return true; }, tg);
  const moved = !!ctl && await waitFor(host, id => { const r = byId.get(id); return r && Math.abs(r.tx - 53) < 2 && Math.abs(r.ty - 59) < 2; }, tg.id, 5000);
  check(S, moved, `control: the same order from the friend's own page reaches the host (unit ${tg.id} goes to 53, 59: ${moved})`);
  // a watcher entry that never builds the battle: the host stops re-sending the start after about 15 s
  const code = await E(host, () => net.code);
  const stale = await open(roomOf(link));
  await E(stale, c => { net.code = c; setPresence({ g: { v: 2, code: c, role: 'watch', nm: 'Stale' } }); }, code);
  const on = await waitFor(host, () => !!net.wWait && !!(net.gNow && net.gNow.start), null, 5000);
  const s0 = Date.now();
  const off = await waitFor(host, () => !net.wWait && !(net.gNow && net.gNow.start), null, 25000);
  const lapse = Date.now() - s0;
  check(S, on && off && lapse < 17000, `a watcher entry that never builds the battle: the host re-sends the start (${on}) and stops after ${lapse} ms (target about 15,000), smaller parts end with it`);
  await stale.context().close(); pages.splice(pages.indexOf(stale), 1);
}

// ---------- D2: take back an army after a drop ----------
// 2 v 2 of four people: a friend's page is closed mid-battle, the computer plays the army, a new page opens the invite
// link, takes the army back, and must show the host's men per army within 5 s and give orders; a second claim is refused
// per army: men still fighting, men lost (stats.lost) and units broken, as a page shows them
const MEN = () => ARMIES.map(A => { const u = regs.filter(r => r.army === A.id); return [u.filter(r => r.alive && !r.flee && !r.wait).reduce((t, r) => t + r.n, 0), stats.lost[A.id] || 0, u.filter(r => r.broken).length]; });
async function takeback() {
  const S = 'takeback';
  console.log(`\n${S}: 2 v 2 of four people, a friend leaves mid-battle and a new page takes the army back; friends' lines ${NET}`);
  const host = await open();
  await E(host, PRESENCE_METER);
  await host.click('#modeSeg button[data-kind="team"]');
  await fogOn(host);
  await E(host, () => setLobbySize(2));
  await host.click('#hostBtn');
  const link = await host.inputValue('#mpLinkTxt');
  const friends = [];
  for (let i = 1; i < 4; i++) {
    const f = await open(roomOf(link));
    const bad = await seat(f, i);
    if (bad) { check(S, false, bad); return; }
    friends.push(f);
  }
  await waitFor(host, () => !document.getElementById('mpBegin').disabled, null, 5000);
  await host.click('#mpBegin');
  const all = await Promise.all([host, ...friends].map(p => toBattle(p)));
  check(S, all.every(Boolean), `all 4 pages start the battle (${all.filter(Boolean).length})`);
  if (!all.every(Boolean)) return;
  await Promise.all([host, ...friends].map(p => waitFor(p, () => countdown === 0)));
  const hostTeam = await E(host, () => myTeam());
  const info = await Promise.all(friends.map(f => E(f, () => ({ team: myTeam(), slot: net.slot, army: myArmy }))));
  const gi = info.findIndex(x => x.team === hostTeam), gone = friends[gi], slot = info[gi].slot;
  const stay = friends.filter(f => f !== gone);
  // real fighting first, so there is something to catch up on: the computer plays every army on the host's page until men
  // have fallen and a unit has broken (at most 90 s), then the people's armies are theirs again
  const owners = await E(host, () => { const o = ARMIES.map(A => A.owner); for (const A of ARMIES) A.owner = 'ai'; return o; });
  const fought = await waitFor(host, () => stats.lost.reduce((t, n) => t + n, 0) >= 60 && regs.some(r => r.broken), null, 180000);   // WebKit on GitHub's runner needs more than 90 s (issue 61)
  await E(host, o => ARMIES.forEach((A, i) => { A.owner = o[i]; }), owners);
  const pre = await E(host, MEN);
  check(S, fought, `the armies fight before the drop (men still fighting, lost, units broken per army: ${JSON.stringify(pre)})`);
  // 1. the friend's page closes: the computer takes the army, and the join list offers it back
  await gone.context().close(); pages.splice(pages.indexOf(gone), 1);
  const toAi = await waitFor(host, s => { const A = ARMIES.find(a => a.slot === s); return A && A.owner === 'ai' && net.free.includes(s); }, slot, 15000);
  const hs = await E(host, s => { const A = ARMIES.find(a => a.slot === s); return { owner: A && A.owner, free: net.free, fr: (net.gNow || {}).fr, open: (net.gNow || {}).open, over }; }, slot);
  check(S, toAi, `the friend's page closes: the computer plays the army and the place is free to take back (${toAi ? 'yes' : 'no'}; ${JSON.stringify(hs)})`);
  await sleep(4000);
  // a page that claims the army but never builds the battle (its guestLaunchN stubbed by the test): after 15 s the computer
  // plays the army again and the place is free, and the page is not seated again while it still asks
  const stuck = await open(roomOf(link));
  await stuck.fill('#nickIn', 'Stuck');
  if (await waitFor(stuck, () => !!document.querySelector('#mp [data-tb]'), null, 10000)) {
    await E(stuck, () => { guestLaunchN = () => {}; });
    await stuck.click('#mp [data-tb]');
    const seated = await waitFor(host, s => { const A = ARMIES.find(a => a.slot === s); return A && A.owner === 'peer'; }, slot, 5000);
    const t0s = Date.now(), freeAt = async () => E(host, s => { const A = ARMIES.find(a => a.slot === s); return { owner: A && A.owner, k: LINEUP.sl[s].k, fr: (net.gNow || {}).fr || [] }; }, slot);
    // issue 48: the stuck page is told within 2 s of the lapse and shows the join list, which offers the army again
    const TOLD = () => net.state === 'browsing' && /could not be taken back in time/.test(document.getElementById('mp').textContent) && !!document.querySelector('#mp [data-tb]');
    let lapseAt = null, toldAt = null;
    while (seated && Date.now() - t0s < 20000 && (lapseAt == null || toldAt == null)) {
      const [h, t] = await Promise.all([E(host, s => { const A = ARMIES.find(a => a.slot === s); return A && A.owner === 'ai'; }, slot), E(stuck, TOLD)]);
      const now = (Date.now() - t0s) / 1000;
      if (h && lapseAt == null) lapseAt = now;
      if (t && toldAt == null) toldAt = now;
      await sleep(100);
    }
    const stuckMsg = await E(stuck, () => document.getElementById('mp').textContent.replace(/\s+/g, ' ').trim().slice(0, 160));
    check(S, lapseAt != null && toldAt != null && toldAt - lapseAt <= 2, `the stuck page is told ${toldAt != null && lapseAt != null ? r1(toldAt - lapseAt) + ' s' : 'never'} after the lapse (lapse ${r1(lapseAt)} s after the claim; target within 2 s) and shows the join list: "${stuckMsg}"`);
    await sleep(Math.max(0, 16000 - (Date.now() - t0s)));
    const at16 = await freeAt();
    await sleep(4000);
    const at20 = await freeAt();
    const ok = st => st.owner === 'ai' && st.k === 'a' && st.fr.includes(slot);
    check(S, seated && ok(at16) && ok(at20), `a page that claims the army but never builds the battle: seated (${seated ? 'yes' : 'no'}), after 16 s ${JSON.stringify(at16)}, after 20 s ${JSON.stringify(at20)} (target: the computer plays it and the place is free)`);
  } else check(S, false, 'the stuck page sees "Take back an army"');
  await stuck.context().close(); pages.splice(pages.indexOf(stuck), 1);
  const back = await open(roomOf(link));
  await back.fill('#nickIn', 'Returner');   // a name of its own (open() numbers pages by count, and one has closed)
  const rival = await open(roomOf(link));
  await rival.fill('#nickIn', 'Rival');
  const listed = await waitFor(back, () => { const b = document.querySelector('#mp [data-tb]'); return !!b && /Take back an army/.test(b.textContent); }, null, 10000);
  const label = listed ? await E(back, () => document.querySelector('#mp [data-tb]').textContent) : null;
  check(S, listed, `a new page opened from the link lists "${label}"`);
  if (!listed) return;
  await waitFor(rival, () => !!document.querySelector('#mp [data-tb]'), null, 10000);
  const nick = await E(back, () => pref.nick);
  // issue 72: record every banner each page shows from now on (a later banner, such as a lieutenant driven from the field,
  // replaces "is back" on screen), watched from the test side
  const BANNERS = () => { const b = document.getElementById('banner'), seen = window.__banners = [];
    new MutationObserver(() => seen.push(b.textContent)).observe(b, { childList: true, characterData: true, subtree: true }); };
  await Promise.all([host, ...stay].map(p => E(p, BANNERS)));
  const t0 = Date.now();
  await back.click('#mp [data-tb]');
  const playing = await waitFor(back, () => net.state === 'playing' && started && net.lastSnap > 0, null, 10000);
  // 2. within 5 s the returning page shows the host's men per army (read on both pages at the same moment)
  // while men fall, a friend's page is a snapshot behind the host: the returned page counts as caught up once it shows the
  // host's numbers, or the very numbers of a friend who never left (read at the same moment)
  let same = false, last = null;
  // the numbers must agree (strict); doing so within 5 s is a timing target (reported only on GitHub's runner, where WebKit
  // took 5.3 s just to build the battle), so the page is given up to 30 s to agree
  while (playing && Date.now() - t0 < 30000 && !same) {
    const [h, b, ...o] = await Promise.all([E(host, MEN), E(back, MEN), ...stay.map(f => E(f, MEN))]);
    last = { host: h, back: b, others: o }; same = [h, ...o].some(x => JSON.stringify(x) === JSON.stringify(b));
    if (!same) await sleep(100);
  }
  const sameAt = (Date.now() - t0) / 1000;
  check(S, playing && same, `the new page takes the army back and shows the same men still fighting, men lost and units broken per army as the host or a friend who never left (${JSON.stringify(last)})`);
  speed(S, playing && same && sameAt <= 5, `the returned page agreed after ${r1(sameAt)} s (target 5)`);
  const owner = await E(host, s => { const A = ARMIES.find(a => a.slot === s); return A ? A.owner : null; }, slot);
  const mineNow = await E(back, () => myArmy);
  const banners = await Promise.all([host, ...stay].map(p => E(p, () => window.__banners.slice())));
  check(S, owner === 'peer' && mineNow === info[gi].army && banners.every(l => l.some(t => t.includes(nick + ' is back'))), `the army is the friend's again on the host (${owner}), the same army on the new page (${mineNow}); banners shown since the take-back: ${banners.map(l => '[' + l.map(t => '"' + t + '"').join(', ') + ']').join(', ')}`);
  // 3. a second claim on the same army is refused
  const game = await E(host, () => ({ c: net.code, p: myPeer() }));
  const refused = await E(rival, ([g, s]) => { joinLobby(g.c, g.p, s, true); return true; }, [game, slot]);
  const told = refused && await waitFor(rival, () => net.state === 'browsing' && /can no longer be taken back/.test(document.getElementById('mp').textContent), null, 10000);
  const owner2 = await E(host, s => LINEUP.sl[s].nm, slot);
  check(S, told && owner2 === nick, `a second claim from another page is refused ("${told ? 'That army can no longer be taken back.' : 'no message'}"; the place stays with ${owner2})`);
  await rival.context().close(); pages.splice(pages.indexOf(rival), 1);
  // 4. the returned page gives orders
  await orderTest(S, host, back);
  const pmax = await E(host, () => window.__pmax);
  check(S, pmax > 0 && pmax < 4096, `the host's largest presence was ${pmax} bytes, the re-sent start included (limit 4,096)`);
  // 5. the other team concedes; the reports agree on every page, the returned one too
  for (const [i, f] of friends.entries()) if (f !== gone && info[i].team !== hostTeam) await concedeBy(f);
  // after a concession the winners keep cutting down the fleeing men on the host's field behind the end screen; those men
  // no longer count once the battle has ended (issue 61: before, the host's losses kept rising for minutes, and friends'
  // pages showed them at their own moments), so the host's losses must stand still from the end on
  await Promise.all([host, ...stay, back].map(p => waitFor(p, () => over, null, 30000)));
  const lostEnd = await E(host, () => JSON.stringify(stats.lost));
  const lostSeen = new Set([lostEnd]), tEnd = await E(host, () => time);
  for (const t0 = Date.now(); Date.now() - t0 < 8000;) { lostSeen.add(await E(host, () => JSON.stringify(stats.lost))); await sleep(250); }
  const tNow = await E(host, () => time);
  check(S, lostSeen.size === 1, `after the end the host's losses stand still (${[...lostSeen].join(' then ')} over ${r1(tNow - tEnd)} s of the host's battle time running on)`);
  await endTest(S, host, [...stay, back]);
  await noErrors(S, [host, ...stay, back]);
  for (const p of [host, ...stay, back]) { await p.context().close(); pages.splice(pages.indexOf(p), 1); }
}

// ---------- D7: computer allies answer pings ----------
const ANSWER = () => [...document.querySelectorAll('#toasts div')].map(d => d.textContent).filter(t => / on our way$/.test(t));
async function allyPing() {
  const S = 'allyping';
  console.log(`\n${S}: computer allies answer pings, solo and online`);
  // solo: a 2 v 2 team battle against the computer, with a computer ally
  const solo = await open();
  await solo.click('#modeSeg button[data-kind="team"]');
  await setObj(solo);
  await E(solo, () => setLobbySize(2));
  await solo.click('#startBtn');
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    const ok = await E(solo, () => {
      const vis = id => !document.getElementById(id).classList.contains('hidden');
      if (vis('setup')) document.getElementById('nextBtn').click();
      else if (vis('deploy') && !document.getElementById('readyBtn').disabled) document.getElementById('readyBtn').click();
      return started && countdown === 0 && mode === 'solo';
    });
    if (ok) break;
    await sleep(250);
  }
  const chat = await E(solo, () => started && !document.getElementById('chat').classList.contains('hidden'));
  check(S, chat, 'solo 2 v 2: the quick-message buttons show (computer ally on your team)');
  const pt = await E(solo, () => {
    const en = regs.filter(r => r.alive && r.team !== myTeam());
    const x = en.reduce((t, r) => t + r.x, 0) / en.length, y = en.reduce((t, r) => t + r.y, 0) / en.length;
    net.lastPing = { x, y, t: performance.now() };
    return { x, y, ally: ARMIES.find(A => A.team === myTeam() && A.id !== myArmy).id };
  });
  await solo.click('#chat button[data-q="0"]');
  const s1 = await E(solo, P => ({ n: regs.filter(r => r.ping && r.ping.m === 0).map(r => [r.army, Math.round(Math.hypot(r.x - P.x, r.y - P.y)), !!r.hero]), toasts: [...document.querySelectorAll('#toasts div')].map(d => d.textContent) }), pt);
  check(S, s1.n.length === 2 && s1.n.every(u => u[0] === pt.ally && !u[2]) && s1.toasts.some(t => / on our way$/.test(t)),
    `solo: "Attack here" sends ${s1.n.length} units of the computer ally (army ${pt.ally}) and a toast answers ("${s1.toasts.join('" / "')}")`);
  await sleep(4000);
  const s2 = await E(solo, P => regs.filter(r => r.ping && r.ping.m === 0).map(r => r.engaged.length || (r.target && Math.hypot(r.target.x - P.x, r.target.y - P.y) < 300) ? 0 : Math.round(Math.hypot(r.x - P.x, r.y - P.y))), pt);
  check(S, s2.length === 2 && s2.every((d, i) => d < s1.n[i][1]), `solo: after 4 s both are nearer the point or fighting there (${s1.n.map(u => u[1]).join(', ')} -> ${s2.join(', ')})`);
  await noErrors(S, [solo]);
  await solo.context().close(); pages.splice(pages.indexOf(solo), 1);

  // online: host + computer (team 0) against a friend + computer (team 1)
  const host = await open();
  await host.click('#modeSeg button[data-kind="team"]');
  await setObj(host);
  await E(host, () => setLobbySize(2));
  await host.click('#hostBtn');
  const link = await host.inputValue('#mpLinkTxt');
  const f = await open(roomOf(link));
  const listed = await waitFor(f, () => !!document.querySelector('#mp [data-slot="4"]'), null, 10000);
  if (!listed) { check(S, false, 'the friend sees the open place on the second team'); return; }
  await f.click('#mp [data-slot="4"]');
  if (!await waitFor(f, () => net.state === 'lobby', null, 10000)) { check(S, false, 'the friend is seated'); return; }
  await host.selectOption('#lobby select[data-slot="1"][data-f="k"]', 'a');
  await host.selectOption('#lobby select[data-slot="5"][data-f="k"]', 'a');
  await waitFor(host, () => !document.getElementById('mpBegin').disabled, null, 5000);
  await host.click('#mpBegin');
  const both = await Promise.all([host, f].map(p => toBattle(p)));
  check(S, both.every(Boolean), 'host and friend start the battle');
  if (!both.every(Boolean)) return;
  await Promise.all([host, f].map(p => waitFor(p, () => countdown === 0)));
  // the friend aims "Attack here" at the host's team
  const fp = await E(f, () => {
    const en = regs.filter(r => r.alive && r.team !== myTeam());
    const x = en.reduce((t, r) => t + r.x, 0) / en.length, y = en.reduce((t, r) => t + r.y, 0) / en.length;
    net.lastPing = { x, y, t: performance.now() };
    return { x, y, team: myTeam(), ally: ARMIES.find(A => A.team === myTeam() && A.id !== myArmy).id };
  });
  await f.click('#chat button[data-q="0"]');
  const moved = await waitFor(host, A => regs.filter(r => r.ping && r.ping.m === 0 && r.army === A).length === 2, fp.ally, 10000);
  const h1 = await E(host, P => regs.filter(r => r.ping && r.ping.m === 0).map(r => [r.army, Math.round(Math.hypot(r.x - P.x, r.y - P.y)), !!r.hero, ARMIES[r.army].owner]), fp);
  const fToast = await waitFor(f, () => [...document.querySelectorAll('#toasts div')].some(d => / on our way$/.test(d.textContent)), null, 5000);
  check(S, moved && h1.length === 2 && h1.every(u => u[0] === fp.ally && u[3] === 'ai' && !u[2]) && fToast,
    `online: the friend's "Attack here" sends ${h1.length} units of the host's computer ally of the friend's team (army ${fp.ally}); the friend's page shows the toast: ${fToast}`);
  await sleep(4000);
  const h2 = await E(host, P => regs.filter(r => r.ping && r.ping.m === 0).map(r => r.engaged.length || (r.target && Math.hypot(r.target.x - P.x, r.target.y - P.y) < 300) ? 0 : Math.round(Math.hypot(r.x - P.x, r.y - P.y))), fp);
  check(S, h2.length === 2 && h2.every((d, i) => d < h1[i][1]), `online: after 4 s both are nearer the point or fighting there on the host's page (${h1.map(u => u[1]).join(', ')} -> ${h2.join(', ')})`);
  const hostSaw = await E(host, () => regs.some(r => r.ping && r.team === myTeam()));
  check(S, !hostSaw, "the host's own computer ally did not answer the other team's message");
  // forged messages move nothing: the friend names the host's army or a computer army in pg[5], and a watcher dressed
  // as that friend (role 'guest', the friend's place) names the friend's army; none is answered ("Help me" is unused so far)
  const fa = await E(f, () => ({ me: myArmy, host: ARMIES.find(A => A.owner === 'peer').id, ai: ARMIES.filter(A => A.owner === 'ai').map(A => A.id), round: net.round, slot: net.slot }));
  let seq = 1000;
  for (const army of [fa.host, ...fa.ai]) {
    await E(f, ([sq, a]) => net.room.presence({ pg: [sq, 800, 600, 1, 0, a, net.round] }), [seq++, army]);
    await sleep(700);
  }
  const w = await open(roomOf(link));
  const offered = await waitFor(w, () => !!document.querySelector('#mp [data-watch]'), null, 10000);
  if (offered) {
    await w.click('#mp [data-watch]');
    await waitFor(w, () => net.watch && started, null, 20000);
    await E(w, P => net.room.presence({ g: { ...watchG(), role: 'guest', slot: P.slot, started: P.round }, pg: [5, 800, 600, 1, 0, P.me, P.round] }), fa);
    await sleep(1500);
  }
  const forged = await E(host, () => regs.filter(r => r.ping && r.ping.m === 1).length);
  check(S, offered && forged === 0, `forged "Help me" messages (the friend naming the host's army and ${fa.ai.length} computer armies; a watcher dressed as the friend naming the friend's army) move no unit on the host (${forged} answered; watcher joined: ${offered})`);
  await w.context().close(); pages.splice(pages.indexOf(w), 1);
  // the host asks its own computer ally to hold where it stands
  const hp = await E(host, () => {
    const al = regs.filter(r => r.alive && !r.flee && r.team === myTeam() && r.army !== myArmy && !r.hero);
    const x = al.reduce((t, r) => t + r.x, 0) / al.length, y = al.reduce((t, r) => t + r.y, 0) / al.length;
    cam.x = x; cam.y = y; return { x, y };
  });
  await E(host, P => sendPing(P.x, P.y, 2), hp);
  const hh = await E(host, () => ({ held: regs.filter(r => r.ping && r.ping.m === 2 && r.team === myTeam()).filter(r => r.hold).length, toasts: [...document.querySelectorAll('#toasts div')].map(d => d.textContent) }));
  await sleep(1500);
  const fHold = await E(f, () => regs.filter(r => r.hold && r.team !== myTeam()).length);
  check(S, hh.held > 0 && fHold === hh.held && hh.toasts.some(t => / on our way$/.test(t)), `online: the host's "Hold" makes ${hh.held} units of its computer ally hold, with the toast; the friend's page draws ${fHold} holding enemy units (fog off)`);
  await noErrors(S, [host, f]);
  for (const p of [host, f]) { await p.context().close(); pages.splice(pages.indexOf(p), 1); }
}

// issue 20 (D5): a 2 v 2 of four people with objectives off ends by the battle clock; the host's battle time is moved to just
// before the clock, and every page must show the same clock-ended end screen, winner and battle time as the host
async function clockGame() {
  const S = 'clock';
  console.log(`\n${S}: 2 v 2 of four people, objectives off, ended by the 8-minute clock; friends' lines ${NET}`);
  const host = await open();
  await host.click('#modeSeg button[data-kind="team"]');
  const b = host.locator('#objSeg button[data-obj="0"]');
  if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click();
  await host.click('#clockSeg button[data-clock="8"]');
  await E(host, () => setLobbySize(2));
  await host.click('#hostBtn');
  const link = await host.inputValue('#mpLinkTxt');
  const friends = [];
  for (let i = 1; i < 4; i++) {
    const f = await open(roomOf(link));
    const bad = await seat(f, i);
    if (bad) { check(S, false, bad); return; }
    friends.push(f);
  }
  await waitFor(host, () => !document.getElementById('mpBegin').disabled, null, 5000);
  await host.click('#mpBegin');
  const all = [host, ...friends];
  const ok = await Promise.all(all.map(p => toBattle(p)));
  check(S, ok.every(Boolean), `all 4 pages start the battle (${ok.filter(Boolean).length})`);
  if (!ok.every(Boolean)) return;
  await Promise.all(all.map(p => waitFor(p, () => countdown === 0)));
  await sleep(3000);
  const rl = await Promise.all(all.map(p => E(p, () => ({ obj: rules.obj, clock: rules.clock, hud: document.getElementById('time').textContent, left: document.getElementById('speed').textContent }))));
  check(S, rl.every(r => !r.obj && r.clock === 8 && /^left/.test(r.left)), `objectives off and an 8-minute clock on every page, the clock counts down (${rl.map(r => r.hud).join(', ')})`);
  // five men of the second team fall (on the host's page, which runs the battle), so the first team ends with the larger share
  await E(host, () => { const u = regs.find(r => r.team === 1 && r.alive && !r.hero && r.n > 10); for (let i = 0; i < 5; i++) killOne(u); time = rules.clock * 60 - 2; });
  const ended = await Promise.all(all.map(p => waitFor(p, () => over && !document.getElementById('end').classList.contains('hidden'), null, 30000)));
  check(S, ended.every(Boolean), `every page shows the end screen (${ended.filter(Boolean).length} of 4)`);
  await sleep(3000);
  const ends = await Promise.all(all.map(p => E(p, () => ({ w: winner, byClock: endByClock, byFlood: endByFlood, team: myTeam(), title: document.getElementById('endTitle').textContent,
    sub: document.getElementById('endSub').textContent, stats: document.getElementById('endStats').textContent, lost: JSON.stringify(stats.lost) }))));
  const h = ends[0];
  const sameEnd = ends.every(e => e.byClock && !e.byFlood && e.w === h.w && e.lost === h.lost && e.stats === h.stats);
  check(S, sameEnd && h.w === 0, `ended by the clock on every page with the same winner (team ${h.w}, expected 0), men lost ${h.lost} and "${h.stats}"`, ends);
  const want = e => h.w === -1 ? ['A draw', 'Time is up: both sides kept as large a share of their men'] : e.team === h.w ? ['Victory', 'Time is up: your side kept the larger share of its men'] : ['Defeat', 'Time is up: your side kept a smaller share of its men'];
  const texts = ends.every(e => e.title === want(e)[0] && e.sub === want(e)[1]);
  check(S, texts && /Battle time 8:00/.test(h.stats), `the clock-ended end screen on every page: ${ends.map(e => e.title + ' / ' + e.sub).join(' | ')}`);
  // issue 67: the host's field runs on behind the end screen (here: men of both teams fall there and a unit is cut down to
  // its last man), but the report keeps the numbers of the end: read on every page at the same moment, it is identical,
  // and identical to what it showed before those men fell
  // the text of the table and the chart's labels, and the chart's last sample (time and men still fighting per army)
  const rep = () => Promise.all(all.map(p => E(p, () => ((document.getElementById('endReport') || {}).innerText || '').replace(/ \((you|your team)\)/g, '') +
    ' | last sample ' + JSON.stringify([hist.t[hist.t.length - 1], hist.v[hist.v.length - 1]]))));
  let r0, same0 = false;
  for (const t0 = Date.now(); ;) { r0 = await rep(); same0 = r0.every(r => r === r0[0]); if (same0 || Date.now() - t0 > 30000) break; await sleep(500); }
  check(S, same0 && /standing/i.test(r0[0]) && /last sample \[48[0-9]/.test(r0[0]), `the battle report is identical on every page after the clock end (${r0[0].length} characters)`, same0 ? undefined : r0);
  if (!same0) r0.forEach((r, i) => console.log(`      ${S}  ${i ? 'page ' + i : 'host'} report: ${JSON.stringify(r)}`));
  const fell = await E(host, () => {
    const a = regs.filter(r => r.alive && !r.flee && !r.hero), u = a.find(r => r.team === 0 && r.n > 10), v = a.filter(r => r.team === 1).sort((x, y) => x.n - y.n)[0];
    let k = 0;
    for (let i = 0; i < 8 && u.alive; i++) { killOne(u); k++; }
    while (v.alive) { killOne(v); k++; }
    return { k, standing: ARMIES.map(A => strength(A.id)[0]) };
  });
  await sleep(4000);   // snapshots carry the new men to the friends' pages, and every page refreshes its report
  const r1 = await rep();
  const kept = r1.every(r => r === r0[0]);
  check(S, kept, `after the end ${fell.k} more men fell on the host's field (now ${fell.standing.join(', ')} still fighting), and the report read on every page at the same moment is unchanged`, kept ? undefined : r1);
  if (!kept) r1.forEach((r, i) => console.log(`      ${S}  ${i ? 'page ' + i : 'host'} report: ${JSON.stringify(r)}`));
  await noErrors(S, all);
  for (const p of all) { await p.context().close(); pages.splice(pages.indexOf(p), 1); }
}

// issue 29: a stranger finds a public game without the link and joins it
async function publicGame() {
  const S = 'public';
  console.log(`\n${S}: a public 2 v 2 lobby found and joined by a stranger's page without the invite link`);
  const lobbies = p => E(p, async () => { const r = await fetch('/lobbies', { cache: 'no-store' }); return r.json(); });
  const host = await open();
  await host.click('#modeSeg button[data-kind="team"]');
  await E(host, () => setLobbySize(2));
  await host.click('#hostBtn');
  const link = await host.inputValue('#mpLinkTxt'), room = roomOf(link);
  const sw = await E(host, () => { const c = document.getElementById('mpPub'); return { there: !!c, on: c && c.checked, pub: 'pub' in net.gNow, note: (document.getElementById('pubNote') || {}).textContent || '' }; });
  check(S, sw.there && !sw.on && !sw.pub && /close open places or host anew/.test(sw.note), `the host's lobby has the Public game switch, off by default, with the note (${JSON.stringify(sw)})`);
  await host.click('#mpPub');
  check(S, await waitFor(host, () => net.gNow.pub === 1, null, 5000), 'switched on, the host\'s lobby says it is public');
  // a stranger: no link, only the site's address
  const st = await open();
  const findShown = await E(st, () => !document.getElementById('findBtn').classList.contains('hidden'));
  await st.click('#findBtn');
  const found = await waitFor(st, r => !!document.querySelector(`#find [data-room="${r}"]`), room, 40000);
  const text = found ? await st.textContent(`#find [data-room="${room}"]`) : '';
  const code = await E(host, () => net.code);
  check(S, findShown && found && /Player 1's game · Team battle, 4 armies · /.test(text) && /3 free places/.test(text) && !text.includes(code),
    `a stranger's page finds it under Find a game: "${text}" (no game code)`);
  const refresh = await E(st, () => ({ on: FIND.on, every: FIND.every, stop: FIND.stop }));
  check(S, refresh.on && refresh.every === 15000 && refresh.stop === 300000, 'the list refreshes every 15 s while open and stops after 5 minutes without a click');
  if (!found) return;
  await st.click(`#find [data-room="${room}"]`);
  await st.waitForFunction(r => typeof net === 'object' && !!net.room && location.hash === '#' + r, room, { timeout: 15000 });
  const bad = await seat(st, 'stranger');
  const seated = await E(host, () => LINEUP.sl.map((x, i) => ({ ...x, i })).find(x => x.k === 'p'));
  check(S, !bad && seated && seated.nm === 'Player 2', `Join opens the room as the link does, and the stranger takes a place (${bad || 'seated as ' + (seated && seated.nm)})`);
  if (bad || !seated) return;
  // the entry follows: two free places now
  let L = null;
  for (const t0 = Date.now(); Date.now() - t0 < 25000; await sleep(1000)) { L = await lobbies(st); const g = L.games.find(x => x.room === room); if (g && g.free === 2) break; }
  check(S, !!(L && L.games.find(x => x.room === room && x.free === 2)), 'the list shows two free places once the stranger is seated', L);
  // Remove: the stranger goes back to the list and is not seated again
  await host.selectOption(`#lobby select[data-f="k"][data-slot="${seated.i}"]`, 'r');
  const back = await waitFor(st, () => net.state === 'browsing', null, 10000);
  const placeOpen = await E(host, i => LINEUP.sl[i].k === 'o', seated.i);
  let again = false;
  if (await waitFor(st, () => !!document.querySelector('#mp [data-slot]'), null, 10000)) { await st.click('#mp [data-slot]'); again = await waitFor(st, () => net.state === 'lobby', null, 5000); }
  const hostSaw = await E(host, () => LINEUP.sl.filter(x => x.k === 'p').length);
  check(S, back && placeOpen && !again && hostSaw === 0, `Remove sends the stranger back to the list (${back}), opens the place (${placeOpen}) and keeps that page out (seated again: ${again}, ${hostSaw} seated on the host)`);
  // the switch off: off the list
  await host.click('#mpPub');
  let gone = false;
  for (const t0 = Date.now(); Date.now() - t0 < 25000 && !gone; await sleep(1000)) gone = !(await lobbies(st)).games.some(x => x.room === room);
  check(S, gone, 'the switch off takes the game off the list');
  await host.click('#mpPub');
  let back2 = false;
  for (const t0 = Date.now(); Date.now() - t0 < 25000 && !back2; await sleep(1000)) back2 = (await lobbies(st)).games.some(x => x.room === room);
  await host.context().close(); pages.splice(pages.indexOf(host), 1);
  let left = false;
  for (const t0 = Date.now(); Date.now() - t0 < 25000 && !left; await sleep(1000)) left = !(await lobbies(st)).games.some(x => x.room === room);
  check(S, back2 && left, `on again: listed again (${back2}); the host's page closes: off the list (${left})`);
  await noErrors(S, [st]);
  await st.context().close(); pages.splice(pages.indexOf(st), 1);
}

async function main() {
  build({ test: true });
  relay = await startRelay(Number(opt('port', 8795)));
  browser = await playwright[BROWSER].launch({ headless: !args.includes('--headed') });
  browser.on('disconnected', () => browser.__closing || console.log(`LOST  the browser disconnected at ${((Date.now() - t00) / 1000).toFixed(1)} s`));
  console.log(`${BROWSER} ${browser.version()}`);
  // each game on its own: a game that stops early (a failed check, or a script error such as a click timing out) is a
  // failure, then its pages are closed so they do not slow the next games; before issue 68 they kept running, and one
  // failure in WebKit made the next games fail too
  const game = async (S, fn) => {
    const before = new Set(pages), lost0 = lost.length;
    try { await fn(); }
    catch (e) {
      // where it stopped: the test's own line in the error's stack, the last check printed, pages lost in this game
      const at = (String(e && e.stack || '').split('\n').find(l => /online\.mjs:\d+/.test(l)) || '').trim().replace(/^at\s+/, '').replace(/\(?file:\/\/\S*\/(online\.mjs:\d+):\d+\)?/, '$1');
      const gone = lost.slice(lost0);
      check(S, false, `the game ran to its end without a script error in the test (${String(e && e.message || e).split('\n')[0]}; at ${at || 'unknown'}; after the check "${lastCheck[S] || 'none yet'}"; pages lost: ${gone.length ? gone.join('; ') : 'none'})`);
    }
    finally { for (const p of pages.filter(q => !before.has(q))) { await p.context().close().catch(() => {}); pages.splice(pages.indexOf(p), 1); } }
  };
  try {
    if (want('duel')) await game('duel', duel);
    if (want('team4')) await game('team4', () => team('team4', 2));
    if (want('team6')) await game('team6', () => team('team6', 3));
    if (want('ffa7')) await game('ffa7', () => team('ffa7', 7, 'ffa'));
    if (want('team8') || want('watch')) await game('team8', () => team('team8', 4));   // watch compares the host's largest presence with team8's
    if (want('takeback')) await game('takeback', takeback);
    if (want('watch')) await game('watch', () => team('watch', 4));
    if (want('allyping')) await game('allyping', allyPing);
    if (want('clock')) await game('clock', clockGame);
    if (want('public')) await game('public', publicGame);
  } finally {
    for (const p of pages) await p.context().close().catch(() => {});
    browser.__closing = true;   // closed by the test: not lost
    await browser.close();
    await relay.stop();
    build();
    out.speedMisses = speedMisses;
    fs.mkdirSync(path.join(HERE, 'out'), { recursive: true });   // written even when a run stops, for the workflow's artifact
    fs.writeFileSync(path.join(HERE, 'out', 'online-' + (BROWSER === 'chromium' ? '' : BROWSER + '-') + NET_NAME.replace(/[^a-z0-9]+/gi, '_') + '.json'), JSON.stringify(out, null, 1));
  }
  const soft = speedMisses ? `; ${speedMisses} timing target(s) missed, reported only` : '';
  console.log(failed ? `${failed} check(s) failed${soft}` : `all online checks passed${soft}`);
  process.exit(failed ? 1 : 0);
}
await main();
