// T8.1: the automatic smoke run against the deployed site (WEBSITE-PLAN.md, Phase 3 "Real world").
//   node tests/t8.mjs [address]     default https://field-of-kings.fieldofkings.workers.dev
// 1. The page and its files load with the site's headers, and the page is this build (window.__BUILD).
// 2. In window-less Chromium: no script errors, Host and Join shown, a solo Classic battle starts and runs.
// 3. Two scripted players meet in a room on the real relay and exchange 1,000 messages (500 there and back);
//    the round trip to the relay is recorded (ping/pong, answered without waking the room).
import { chromium } from 'playwright';
import { newGamePage, pageHealth, toBattle } from './e2e/lib.mjs';
import { rawPlayer, sleep, pct } from './lib/players.mjs';

const SITE = (process.argv[2] || 'https://field-of-kings.fieldofkings.workers.dev').replace(/\/$/, '');
const WS = SITE.replace(/^http/, 'ws');
let fails = 0;
const say = (ok, msg) => { if (!ok) fails++; console.log((ok ? 'PASS  ' : 'FAIL  ') + msg); };
const note = msg => console.log('      ' + msg);

// 1. Files and headers
{
  const t0 = performance.now();
  const r = await fetch(SITE + '/');
  const html = await r.text();
  const ms = Math.round(performance.now() - t0);
  const h = k => r.headers.get(k) || '';
  say(r.status === 200, `page loads: HTTP ${r.status}, ${html.length} bytes in ${ms} ms`);
  say(h('content-security-policy').includes("script-src 'sha256-"), 'content policy allows scripts by hash only');
  say(h('x-frame-options') === 'DENY' && h('content-security-policy').includes("frame-ancestors 'none'"), 'other sites may not frame the page');
  const bv = (html.match(/__BUILD\s*=\s*["']([^"']+)/) || [])[1];
  note('build on the site: ' + bv);
  for (const f of ['/favicon.svg', '/preview.jpg', '/fonts/fonts.css', '/fonts/cinzel-latin.woff2', '/fonts/inter-latin.woff2']) {
    const x = await fetch(SITE + f);
    say(x.status === 200, `${f}: HTTP ${x.status}, ${(await x.arrayBuffer()).byteLength} bytes`);
  }
  const other = rawPlayer(WS, 'ABCDEF', { origin: 'https://example.com' });
  await other.ready.catch(() => {});
  say(!other.id && !!other.closed, `the relay refuses another site's page (closed ${other.closed && other.closed.code}, no hello)`);
}

// 2. The page in a browser
{
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const { page, errors } = await newGamePage(context, SITE + '/');
  const ui = await page.evaluate(() => ({
    host: !document.getElementById('hostBtn').classList.contains('hidden'),
    join: !document.getElementById('joinBtn').classList.contains('hidden'),
    note: document.getElementById('mpNote').textContent,
  }));
  say(ui.host && ui.join, `Host and Join are shown (note: "${ui.note}")`);
  say(!/sign/i.test(ui.note), 'the note does not mention signing in');
  await toBattle(page, 'classic');
  const t0 = await page.evaluate(() => time);
  await sleep(5000);
  const t1 = await page.evaluate(() => time);
  say(t1 - t0 > 3, `a solo Classic battle starts and runs (${(t1 - t0).toFixed(1)} s of battle in 5 s)`);
  const ph = await pageHealth(page);
  say(!ph.errors && !ph.errorBox && !errors.length, `no script errors (${ph.errors || 0}${errors.length ? '; ' + errors.join(' | ') : ''})`);
  await browser.close();
}

// 3. Two players on the real relay
{
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const room = Array.from({ length: 6 }, () => A[Math.floor(Math.random() * A.length)]).join('');
  const origin = SITE;
  const a = rawPlayer(WS, room, { origin }); await a.ready;
  const b = rawPlayer(WS, room, { origin }); await b.ready;
  say(a.id && b.id && b.hello.peers && b.hello.peers.some(p => p.peer === a.id), `two players meet in room ${room} (${a.id}, ${b.id})`);

  // Round trip to the relay: 20 pings each way, answered by the relay itself.
  const rtt = [];
  for (let i = 0; i < 20; i++) {
    const n = a.got.length, t = performance.now();
    a.ws.send('ping');
    while (!a.got.slice(n).some(g => g.m === 'pong')) await sleep(1);
    rtt.push(performance.now() - t);
    await sleep(50);
  }
  note(`round trip to the relay (ping): ${pct(rtt, 0.5).toFixed(0)} ms median, ${Math.min(...rtt).toFixed(0)} best, ${Math.max(...rtt).toFixed(0)} worst`);

  // 500 there and back: a sends n, b answers n as soon as it sees it; at most one round every 40 ms (the relay allows 30 a second).
  const got = (p, who, n) => p.got.some(g => g.m && g.m.t === 'p' && g.m.peer === who && g.m.patch && g.m.patch.n === n);
  const trip = [];
  let lost = 0;
  b.ws.addEventListener('message', e => {
    if (e.data === 'pong') return;
    const m = JSON.parse(e.data);
    if (m.t === 'p' && m.peer === a.id && m.patch && typeof m.patch.n === 'number') b.patch({ n: m.patch.n });
  });
  const start = performance.now();
  for (let n = 1; n <= 500; n++) {
    const t = performance.now();
    a.patch({ n });
    const until = t + 5000;
    while (!got(a, b.id, n) && performance.now() < until) await sleep(1);
    if (got(a, b.id, n)) trip.push(performance.now() - t); else lost++;
    const wait = 40 - (performance.now() - t);
    if (wait > 0) await sleep(wait);
  }
  const secs = (performance.now() - start) / 1000;
  say(lost === 0 && trip.length === 500, `1,000 messages exchanged in ${secs.toFixed(0)} s, ${lost} lost`);
  note(`a message to the other player and the answer back: ${pct(trip, 0.5).toFixed(0)} ms median, ${pct(trip, 0.95).toFixed(0)} for 95 in 100, ${Math.max(...trip).toFixed(0)} worst`);
  say(!a.closed && !b.closed, 'both connections still open');
  a.close(); b.close();
  await sleep(300);
}

console.log(fails ? `${fails} check(s) failed` : 'all T8.1 checks passed');
process.exit(fails ? 1 : 0);
