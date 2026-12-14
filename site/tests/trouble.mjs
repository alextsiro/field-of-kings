// Things that go wrong in real play (group T5, and T4.5), on the website's own stack: real game pages, the relay under
// `wrangler dev`, a test build with the bad-connection settings (TT3: delays, `__net.stall(ms)`, `__net.drop(ms)`).
//   node tests/trouble.mjs [drops] [limits] [slow] [hidden] [reload] [away] [--hide=60] [--friend-hide=30] [--sleep=60] [--slow=20]
//   [--port=N (the relay's first port, default 8796; the pretend-full relay takes the next free one after it)]
// - drops (window-less Chromium, 2 v 2 of four people, good connection):
//     T4.5 orders given during a stall; T5.3 a friend's line drops for 5 s; T5.5 the host's for 5 s; T5.4 a friend's
//     for 15 s; T5.10 a friend's computer sleeps (the page's scripts paused) for a minute; T5.5 the host's line drops for 15 s.
// - limits (window-less Chromium): T5.8 a page of another version; T5.7 a page opening the link to a full game and
//     to a battle under way; T5.9 a script error on a friend's page and on the host's; T5.6 the host closes its page
//     during a battle; T5.11 the daily allowance used up (a second relay told to pretend).
// - hidden (real windows, since a window-less browser never hides a page: Edge on Windows, Playwright's Chromium
//     elsewhere, under xvfb-run on Linux without a screen): Classic duel; T5.1 the host's tab hidden for --hide seconds,
//     then its window minimised as long; T5.2 the friend's tab hidden for --friend-hide s.
// - reload (window-less Chromium, 2 v 2): a friend reloads the page mid-battle; the computer plays the army until the
//     reloaded page takes it back from the join list (D2), then its units are drawn where the host has them and it gives orders.
// - away (window-less Chromium, 2 v 2, issue 48): the room lets a friend's page go and it comes back with its old peer id:
//     told it was away too long, it takes the army back from the join list without a reload; let go a second time, it is told again it was away too long (issue 71).
// Builds a test build first and the normal build again at the end. Writes tests/out/trouble.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from '../build.mjs';
import { startRelay } from './lib/relay.mjs';
import { launchWindowed, windowedName } from './e2e/lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find(x => x.startsWith('--' + k + '=')); return a ? Number(a.slice(k.length + 3)) : d; };
const which = args.filter(a => !a.startsWith('--'));
const want = s => !which.length || which.includes(s);
const HIDE = opt('hide', 60), FRIEND_HIDE = opt('friend-hide', 30), SLEEP = opt('sleep', 60), SLOW = opt('slow', 20);
const NET = 'delay:20';
const out = { scenarios: {} };
let failed = 0;
const check = (scn, id, ok, text, data) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${text}`);
  if (!ok) failed++;
  (out.scenarios[scn] ||= []).push({ id, ok, text, ...(data !== undefined ? { data } : {}) });
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const r1 = x => x == null ? null : Math.round(x * 10) / 10;

let relay, browser;
const pages = [];

async function open(br, url, init) {
  const ctx = await br.newContext({ viewport: { width: 1280, height: 800 } });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => typeof net === 'object', null, { timeout: 15000 });
  await page.evaluate(n => { if (typeof pref === 'object') pref.nick = n; }, 'Player ' + (pages.length + 1));   // a name is asked for before hosting or joining
  pages.push(page);
  return page;
}
const siteUrl = (hash = '') => relay.url + '/?net=' + NET + (hash ? '#' + hash : '');
const E = (page, fn, arg) => page.evaluate(fn, arg);
const waitFor = (page, fn, arg, ms = 20000) => page.waitForFunction(fn, arg, { timeout: ms, polling: 200 }).then(() => true, () => false);
const roomOf = link => link.slice(link.indexOf('#') + 1);
async function closeAll(list) { for (const p of list) { await p.context().close().catch(() => {}); const i = pages.indexOf(p); if (i >= 0) pages.splice(i, 1); } }

async function toBattle(page, round = 1) {
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    const st = await E(page, () => {
      const vis = id => !document.getElementById(id).classList.contains('hidden');
      if (vis('setup')) document.getElementById('nextBtn').click();
      else if (vis('deploy') && !document.getElementById('readyBtn').disabled) document.getElementById('readyBtn').click();
      return { s: net.state, started, round: net.round };
    });
    if (st.s === 'playing' && st.started && st.round >= round) return true;
    await sleep(250);
  }
  return false;
}

// a 2 v 2 lobby: the host and `seat` friends (more pages may come later); returns { host, link, friends }
async function lobby(br, seat) {
  const host = await open(br, siteUrl());
  await host.click('#modeSeg button[data-kind="team"]');
  await E(host, () => setLobbySize(2));
  await host.click('#hostBtn');
  const link = await host.inputValue('#mpLinkTxt');
  const friends = [];
  for (let i = 0; i < seat; i++) friends.push(await seatFriend(br, link));
  return { host, link, friends };
}
async function seatFriend(br, link) {
  const f = await open(br, siteUrl(roomOf(link)));
  if (!await waitFor(f, () => !!document.querySelector('#mp [data-slot]'), null, 10000)) throw new Error('no open place listed');
  await f.click('#mp [data-slot]');
  if (!await waitFor(f, () => net.state === 'lobby', null, 10000)) throw new Error('friend not seated');
  return f;
}
async function begin(host, friends) {
  await waitFor(host, () => !document.getElementById('mpBegin').disabled, null, 5000);
  await host.click('#mpBegin');
  const all = await Promise.all([host, ...friends].map(p => toBattle(p)));
  await Promise.all([host, ...friends].map(p => waitFor(p, () => countdown === 0)));
  return all.every(Boolean);
}

// how far a friend draws moving units from where the host has them (median of a few samples over a second)
async function lag(host, friend) {
  const d = [];
  for (let i = 0; i < 4; i++) {
    const [t, f] = await Promise.all([E(host, () => regs.filter(r => r.alive && !r.wait).map(r => [r.id, r.x, r.y])), E(friend, () => regs.map(r => [r.id, r.x, r.y]))]);
    const m = new Map(f.map(e => [e[0], e]));
    for (const [id, x, y] of t) if (m.has(id)) d.push(Math.hypot(m.get(id)[1] - x, m.get(id)[2] - y));
    await sleep(250);
  }
  return r1(median(d));
}
const ownerOf = (host, slot) => E(host, s => { const A = ARMIES.find(a => a.slot === s); return A ? A.owner + '/' + A.level : null; }, slot);
const endText = p => E(p, () => document.getElementById('end').classList.contains('hidden') ? null : document.getElementById('endTitle').textContent + ' | ' + document.getElementById('endSub').textContent);

// a friend orders one of its units sideways; true once the host has the order
async function quickOrder(host, friend) {
  const o = await E(friend, () => {
    const u = regs.find(r => mine(r) && r.alive && !r.flee && !r.wait && !r.engFlag && !(r.t && r.t.bodyguard));
    if (!u) return null;
    const tx = Math.round(u.x + 90 * Math.cos(u.a + Math.PI / 2)), ty = Math.round(u.y + 90 * Math.sin(u.a + Math.PI / 2));
    u.tx = tx; u.ty = ty; u.target = null; u.tfacing = null; u.hold = false; sendOrder(u);
    return { id: u.id, tx, ty };
  });
  return !!o && waitFor(host, o => { const r = byId.get(o.id); return r && Math.abs(r.tx - o.tx) < 2 && Math.abs(r.ty - o.ty) < 2; }, o, 5000);
}

// ---------- drops ----------
async function drops() {
  const S = 'drops';
  console.log(`\n${S}: 2 v 2 of four people, good connection`);
  const { host, friends } = await lobby(browser, 3);
  if (!await begin(host, friends)) { check(S, 'setup', false, 'all four pages start the battle'); return; }
  const hostTeam = await E(host, () => myTeam());
  const info = await Promise.all(friends.map(f => E(f, () => ({ team: myTeam(), slot: net.slot }))));
  const foes = friends.filter((f, i) => info[i].team !== hostTeam), ally = friends.find((f, i) => info[i].team === hostTeam);
  const [F1, F3] = foes, F2 = ally, slotOf = f => info[friends.indexOf(f)].slot;

  // T4.5: three orders during a 2.5 s stall (unit A twice, unit B once)
  const o = await E(F1, () => {
    const us = regs.filter(r => mine(r) && r.alive && !r.flee && !r.wait && !r.engFlag && !(r.t && r.t.bodyguard));
    if (us.length < 2) return null;
    const [A, B] = us, pt = (u, d) => [Math.round(u.x + d * Math.cos(u.a + Math.PI / 2)), Math.round(u.y + d * Math.sin(u.a + Math.PI / 2))];
    const order = (u, [x, y]) => { u.tx = x; u.ty = y; u.target = null; u.tfacing = null; u.hold = false; sendOrder(u); };
    window.__net.stall(2500);
    const p1 = pt(A, 120), p2 = pt(B, -120), p3 = pt(A, -150);
    order(A, p1); order(B, p2); order(A, p3);
    return { a: A.id, b: B.id, p1, p2, p3 };
  });
  const at = (r, p) => `Math.abs(byId.get(${r}).tx - ${p[0]}) < 2 && Math.abs(byId.get(${r}).ty - ${p[1]}) < 2`;
  await sleep(1000);
  const early = o && await E(host, `${at(o.a, o.p1)} || ${at(o.a, o.p3)} || ${at(o.b, o.p2)}`);
  await sleep(3000);
  const final = o && await E(host, `(${at(o.a, o.p3)}) && (${at(o.b, o.p2)})`);
  check(S, 'T4.5', !!o && !early && final, `orders given during a 2.5 s stall: none at the host after 1 s (${early ? 'some' : 'none'}); after 4 s both units have their orders and the unit ordered twice has the second (${final ? 'yes' : 'no'})`);

  // T5.3: a friend's line drops for 5 s
  await E(F1, () => window.__net.drop(5000));
  await sleep(3000);
  const mid = await ownerOf(host, slotOf(F1));
  const back = await waitFor(F1, () => !!net.room && net.state === 'playing' && window.__stats.snapAge != null && window.__stats.snapAge < 300, null, 12000);
  await sleep(2000);
  const settled = await lag(host, F1);
  const after = await ownerOf(host, slotOf(F1)), ordered = await quickOrder(host, F1);
  check(S, 'T5.3', !!mid && mid.startsWith('peer') && back && !!after && after.startsWith('peer') && settled != null && settled <= 15 && ordered,
    `a friend's line drops for 5 s: the army stays theirs during (${mid}) and after (${after}); reconnected (${back ? 'yes' : 'no'}); 2 s later units drawn ${settled} map units from their place (median; target 15); a new order reaches the host (${ordered ? 'yes' : 'no'})`);

  // T5.5: the host's line drops for 5 s
  const hT0 = await E(F2, () => net.hT), w0 = Date.now();
  await E(host, () => window.__net.drop(5000));
  await sleep(9000);
  const st = await Promise.all(friends.map(f => E(f, () => ({ s: net.state, over, hT: net.hT }))));
  const rate = (st[friends.indexOf(F2)].hT - hT0) / ((Date.now() - w0) / 1000);
  const owners = await Promise.all(friends.map(f => ownerOf(host, slotOf(f))));
  check(S, 'T5.5', st.every(x => x.s === 'playing' && !x.over) && owners.every(x => !!x && x.startsWith('peer')) && rate > 0.8 && await E(host, () => !!net.room),
    `the host's line drops for 5 s: every friend still in the battle (${st.map(x => x.s).join(', ')}), every army still theirs (${owners.join(', ')}); a friend's battle clock moved ${r1(rate * 100)}% of real time over the 9 s`);

  // T5.4: a friend's line drops for 15 s
  const t4 = Date.now();
  await E(F2, () => window.__net.drop(15000));
  const toAi = await waitFor(host, s => { const A = ARMIES.find(a => a.slot === s); return A && A.owner === 'ai' && A.level === 'major'; }, slotOf(F2), 16000);
  const aiAt = (Date.now() - t4) / 1000;
  const told = await waitFor(F2, () => !document.getElementById('end').classList.contains('hidden'), null, 8000);
  const msg = await endText(F2), menu = await E(F2, () => !document.getElementById('menuBtn').classList.contains('hidden'));
  const seen = await Promise.all([host, F1, F3].map(p => E(p, () => document.getElementById('banner').textContent)));
  check(S, 'T5.4', toAi && aiAt <= 14 && told && /connection/i.test(msg || '') && menu && seen.every(t => /friend has left/i.test(t)),
    `a friend's line drops for 15 s: the computer takes the army over at Major after ${r1(aiAt)} s; the friend's page says "${msg}" with Main menu (${menu ? 'shown' : 'missing'}); the host and the other friends see: ${seen.map(t => '"' + t + '"').join(', ')}`);

  // T5.10: a friend's computer sleeps: the page's scripts paused (debugger) for SLEEP s; its line stays open but silent.
  // (Page.setWebLifecycleState 'frozen' was tried first: window-less Chromium kept running the page's timers.)
  const cdp = await F3.context().newCDPSession(F3);
  const t10 = Date.now();
  await cdp.send('Debugger.enable');
  await cdp.send('Debugger.pause');
  const toAi10 = await waitFor(host, s => { const A = ARMIES.find(a => a.slot === s); return A && A.owner === 'ai'; }, slotOf(F3), (SLEEP + 5) * 1000);
  const aiAt10 = (Date.now() - t10) / 1000;
  await sleep(Math.max(0, SLEEP * 1000 - (Date.now() - t10)));
  await cdp.send('Debugger.resume');
  await cdp.send('Debugger.disable');
  const told10 = await waitFor(F3, () => !document.getElementById('end').classList.contains('hidden'), null, 20000);
  const msg10 = await endText(F3);
  check(S, 'T5.10', toAi10 && aiAt10 <= 30 && told10 && /connection/i.test(msg10 || ''),
    `a friend's computer sleeps for ${SLEEP} s (its scripts paused): the computer takes the army over after ${r1(aiAt10)} s (15 s of silence and 10 s kept); on waking the page says "${msg10}"`);

  // T5.5: the host's line drops for 15 s
  const t5 = Date.now();
  await E(host, () => window.__net.drop(15000));
  const gone = await waitFor(F1, () => !document.getElementById('end').classList.contains('hidden'), null, 20000);
  const goneAt = (Date.now() - t5) / 1000, msg5 = await endText(F1);
  check(S, 'T5.5', gone && goneAt <= 20 && /host/i.test(msg5 || ''), `the host's line drops for 15 s: the friend's page says "${msg5}" after ${r1(goneAt)} s (target within 20)`);
  const errs = [host, ...friends].flatMap((p, i) => p.errors.map(e => `page ${i}: ${e}`));
  check(S, 'errors', errs.length === 0, `no script errors on any page (${errs.length})`, errs.length ? errs.slice(0, 5) : undefined);
  await closeAll([host, ...friends]);
}

// ---------- limits ----------
async function limits() {
  const S = 'limits';
  console.log(`\n${S}: versions, a full game, a battle under way, script errors, closing the host's page, the daily allowance`);
  const { host, link, friends } = await lobby(browser, 1);
  // T5.8: a page of another version (its version number made different before the page's scripts run)
  const old = await open(browser, siteUrl(roomOf(link)), () => { Object.defineProperty(window, '__BUILD', { get: () => '0.0.9+oldpage', set: () => {}, configurable: true }); });
  const oldMsg = await waitFor(old, () => /another version/.test(document.getElementById('mp').textContent) && !!document.querySelector('#mp [data-reload]') && !document.querySelector('#mp [data-slot]'), null, 10000);
  check(S, 'T5.8', oldMsg, `a page of another version is offered "Reload the page to play together" and no place (${oldMsg ? 'yes' : 'no'})`);
  await closeAll([old]);
  // T5.7: every place taken, then a battle under way
  friends.push(await seatFriend(browser, link), await seatFriend(browser, link));
  const late = await open(browser, siteUrl(roomOf(link)));
  const fullMsg = await waitFor(late, () => /under way or full/.test(document.getElementById('mp').textContent), null, 10000);
  const ok = await begin(host, friends);
  const later = await open(browser, siteUrl(roomOf(link)));
  const busyMsg = await waitFor(later, () => /under way or full/.test(document.getElementById('mp').textContent), null, 10000);
  await sleep(2000);
  const still = await Promise.all([host, ...friends].map(p => E(p, () => net.state === 'playing' && !over)));
  check(S, 'T5.7', ok && fullMsg && busyMsg && still.every(Boolean),
    `a ninth person (here a fifth, in a game of four places) and a friend opening the link during the battle are both told the game is under way or full (${fullMsg ? 'yes' : 'no'}, ${busyMsg ? 'yes' : 'no'}); the battle goes on for all four (${still.filter(Boolean).length})`);
  await closeAll([late, later]);
  // T5.9: a script error on a friend's page and on the host's
  for (const [name, p] of [['a friend\'s page', friends[0]], ['the host\'s page', host]]) {
    const before = await E(p, () => window.__stats.errors);
    await E(p, () => { setTimeout(() => { throw new Error('forced test error'); }, 0); });
    const shown = await waitFor(p, () => { const b = document.getElementById('siteError'); return !!b && !b.hidden && /Reload/.test(b.textContent); }, null, 5000);
    const after = await E(p, () => window.__stats.errors);
    check(S, 'T5.9', shown && after > before, `a script error on ${name}: a message with a Reload button (${shown ? 'shown' : 'missing'}); counted in __stats (${before} to ${after})`);
    p.errors = p.errors.filter(e => !/forced test error/.test(e));
  }
  // T5.6: the host closes its page during the battle
  let dialog = null;
  host.on('dialog', d => { dialog = d.type(); d.accept().catch(() => {}); });
  await host.mouse.click(640, 400);   // a click on the field: browsers ask before closing only a page that was used
  const t6 = Date.now();
  await host.close({ runBeforeUnload: true });
  await waitFor(friends[0], () => !document.getElementById('end').classList.contains('hidden'), null, 20000);
  const msg6 = await endText(friends[0]), at6 = (Date.now() - t6) / 1000;
  check(S, 'T5.6', dialog === 'beforeunload' && /host/i.test(msg6 || ''), `the host closes its page during a battle: the browser asks first (${dialog || 'no question'}); once confirmed the friends' pages say "${msg6}" after ${r1(at6)} s`);
  const errs = friends.flatMap((p, i) => p.errors.map(e => `friend ${i}: ${e}`));
  check(S, 'errors', errs.length === 0, `no other script errors (${errs.length})`, errs.length ? errs.slice(0, 5) : undefined);
  await closeAll([host, ...friends]);

  // T5.11: the daily allowance used up
  const full = await startRelay(relay.port + 1, { vars: { PRETEND_FULL: '1' } });
  try {
    const p = await (async () => { const ctx = await browser.newContext(); const pg = await ctx.newPage(); pages.push(pg); await pg.goto(full.url + '/?net=' + NET + '#FULL22'); return pg; })();
    const said = await waitFor(p, () => document.getElementById('mpNote').textContent === 'Online play is full for today. It is back after midnight UTC.', null, 20000);
    const hidden = await E(p, () => document.getElementById('hostBtn').classList.contains('hidden'));
    await p.click('#modeSeg button[data-kind="classic"]');
    await p.click('#startBtn');
    const solo = await toBattleSolo(p);
    check(S, 'T5.11', said && hidden && solo, `with the daily allowance used up the menu says "Online play is full for today. It is back after midnight UTC." (${said ? 'yes' : 'no'}), Host is hidden (${hidden ? 'yes' : 'no'}), and a solo battle starts (${solo ? 'yes' : 'no'})`);
    await closeAll([p]);
  } finally { await full.stop(); }
}
async function toBattleSolo(page) {
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    const st = await E(page, () => {
      const vis = id => !document.getElementById(id).classList.contains('hidden');
      if (vis('setup')) document.getElementById('nextBtn').click();
      else if (vis('deploy') && !document.getElementById('readyBtn').disabled) document.getElementById('readyBtn').click();
      return started && mode === 'solo';
    });
    if (st) return true;
    await sleep(250);
  }
  return false;
}

// ---------- hidden (real windows) ----------
async function hidden() {
  const S = 'hidden';
  console.log(`\n${S}: Classic duel in two ${windowedName()} windows; the host hidden ${HIDE} s, minimised ${HIDE} s; the friend hidden ${FRIEND_HIDE} s`);
  const edge = await launchWindowed();
  try {
    const host = await open(edge, siteUrl());
    await host.click('#modeSeg button[data-kind="classic"]');
    await host.click('#hostBtn');
    const link = await host.inputValue('#mpLinkTxt');
    const friend = await open(edge, siteUrl(roomOf(link)));
    await waitFor(friend, () => !!document.querySelector('#mp [data-code]'), null, 10000);
    await friend.click('#mp [data-code]');
    const both = await Promise.all([toBattle(host), toBattle(friend)]);
    await Promise.all([host, friend].map(p => waitFor(p, () => countdown === 0)));
    if (!both.every(Boolean)) { check(S, 'setup', false, 'both pages start the battle'); return; }
    // how fast the friend's battle clock runs while the host is away, against real time
    const watch = async seconds => {
      const a = await E(friend, () => net.hT), h0 = await E(host, () => time), t0 = Date.now(), hiddenSeen = [];
      while (Date.now() - t0 < seconds * 1000) { hiddenSeen.push(await E(host, () => document.hidden)); await sleep(1000); }
      const b = await E(friend, () => net.hT), h1 = await E(host, () => time);
      return { rate: (b - a) / ((Date.now() - t0) / 1000), hostRate: (h1 - h0) / ((Date.now() - t0) / 1000), hidden: hiddenSeen.every(Boolean), age: await E(friend, () => window.__stats.snapAge) };
    };
    const other = await host.context().newPage();
    await other.goto('about:blank'); await other.bringToFront();
    const w1 = await watch(HIDE);
    await host.bringToFront(); await other.close();
    const cdp = await host.context().newCDPSession(host);
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
    const w2 = await watch(HIDE);
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
    await host.bringToFront();
    // Edge under Playwright slows a covered or minimised window's frames without saying the page is hidden, so the check
    // is the speed alone; what the browser said is recorded.
    check(S, 'T5.1', w1.rate > 0.95 && w2.rate > 0.95,
      `the host's tab hidden ${HIDE} s (hidden: ${w1.hidden}): the friend's battle ran at ${r1(w1.rate * 100)}% of true speed; window minimised ${HIDE} s (hidden: ${w2.hidden}): ${r1(w2.rate * 100)}% (target: true speed)`, { w1, w2 });
    // T5.2: the friend hides its tab, then comes back
    const fo = await friend.context().newPage();
    await fo.goto('about:blank'); await fo.bringToFront();
    const fHidden = await E(friend, () => document.hidden);
    await sleep(FRIEND_HIDE * 1000);
    const toasts0 = await E(friend, () => document.getElementById('toasts').children.length);
    await friend.bringToFront(); await fo.close();
    await sleep(1000);
    const l = await lag(host, friend), toasts = await E(friend, () => document.getElementById('toasts').children.length);
    check(S, 'T5.2', l != null && l <= 15 && toasts <= 5, `the friend's tab hidden ${FRIEND_HIDE} s (hidden: ${fHidden}); 1 s after it comes back units are drawn ${l} map units from their place (median; target 15); ${toasts} messages on screen (${toasts0} before)`);
    const errs = [host, friend].flatMap((p, i) => p.errors.map(e => `page ${i}: ${e}`));
    check(S, 'errors', errs.length === 0, `no script errors (${errs.length})`, errs.length ? errs.slice(0, 5) : undefined);
    await closeAll([host, friend]);
  } finally { await edge.close(); }
}

// ---------- slow host (T3.2, step 3.2) ----------
// Chromium's processor throttle on the host's page only; the friend's battle clock against real time.
async function slow() {
  const S = 'slow';
  console.log(`\n${S}: Classic duel; the host's processor slowed 6 and 20 times, ${SLOW} s each`);
  // no test lane here: it runs on the page's own timers, which the throttle slows too (a real socket sends off the page)
  const host = await open(browser, relay.url + '/', () => { const W = WebSocket; window.__closes = []; window.WebSocket = function (u, p) { const w = new W(u, p); w.addEventListener('close', e => window.__closes.push([Math.round(performance.now()), e.code, e.reason])); return w; }; window.WebSocket.prototype = W.prototype; Object.assign(window.WebSocket, { OPEN: 1, CLOSED: 3, CONNECTING: 0, CLOSING: 2 }); });
  await host.click('#modeSeg button[data-kind="classic"]');
  await host.click('#hostBtn');
  const link = await host.inputValue('#mpLinkTxt');
  const friend = await open(browser, relay.url + '/#' + roomOf(link));
  await waitFor(friend, () => !!document.querySelector('#mp [data-code]'), null, 10000);
  await friend.click('#mp [data-code]');
  const both = await Promise.all([toBattle(host), toBattle(friend)]);
  await Promise.all([host, friend].map(p => waitFor(p, () => countdown === 0)));
  if (!both.every(Boolean)) { check(S, 'setup', false, 'both pages start the battle'); await closeAll([host, friend]); return; }
  await E(host, () => { const o = sendSnap; window.__sent = 0; window.__bl = 0; sendSnap = function () { window.__sent++; return o.apply(this, arguments); }; setInterval(() => { window.__bl = Math.max(window.__bl, net.room && net.room.backlog || 0); }, 50); });
  const cdp = await host.context().newCDPSession(host);
  const res = {};
  for (const rate of [6, 20]) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await sleep(2000);
    const a = await E(friend, () => net.hT), h0 = await E(host, () => { window.__bl = 0; return { t: time, f: window.__stats.frames || 0, n: window.__sent }; }), t0 = Date.now();
    await sleep(SLOW * 1000);
    const b = await E(friend, () => net.hT), h1 = await E(host, () => ({ t: time, f: window.__stats.frames || 0, over, n: window.__sent, bl: window.__bl }));
    const s = (Date.now() - t0) / 1000;
    res[rate] = { rate: (b - a) / s, hostRate: (h1.t - h0.t) / s, fps: (h1.f - h0.f) / s, over: h1.over, sentPerS: (h1.n - h0.n) / s, maxBacklog: h1.bl };
  }
  // a page this busy may not answer the first time
  for (let k = 0; k < 5; k++) { try { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); break; } catch (e) { await sleep(1000); } }
  res.closes = await E(host, () => window.__closes);
  // the plan's target is 6 times slower; 20 times (2 or 3 frames a second) is reported, not required
  const ok = r => r.over || r.rate > 0.95;
  check(S, 'T3.2', ok(res[6]),
    `host 6 times slower: ${r1(res[6].fps)} frames a second, the friend's battle at ${r1(res[6].rate * 100)}% of true speed; 20 times slower: ${r1(res[20].fps)} frames a second, ${r1(res[20].rate * 100)}% (target: true speed at 6 times; 20 times only reported)`, res);
  const errs = [host, friend].flatMap((p, i) => p.errors.map(e => `page ${i}: ${e}`));
  check(S, 'errors', errs.length === 0, `no script errors (${errs.length})`, errs.length ? errs.slice(0, 5) : undefined);
  await closeAll([host, friend]);
}

// ---------- reload (D2): a friend refreshes the page mid-battle and takes the army back ----------
async function reload() {
  const S = 'reload';
  console.log(`\n${S}: 2 v 2 of four people, a friend reloads the page during the battle`);
  const { host, friends } = await lobby(browser, 3);
  if (!await begin(host, friends)) { check(S, 'setup', false, 'all four pages start the battle'); return; }
  const F = friends[0], info = await E(F, () => ({ slot: net.slot, army: myArmy, nick: pref.nick }));
  await sleep(5000);
  let dialog = null;
  F.on('dialog', d => { dialog = d.type(); d.accept().catch(() => {}); });
  const t0 = Date.now();
  await F.reload();
  await F.waitForFunction(() => typeof net === 'object' && !!net.room, null, { timeout: 15000 });
  await E(F, n => { pref.nick = n; }, info.nick);
  const toAi = await waitFor(host, s => { const A = ARMIES.find(a => a.slot === s); return A && A.owner === 'ai'; }, info.slot, 30000);
  const listed = await waitFor(F, () => !!document.querySelector('#mp [data-tb]'), null, 15000);
  const listAt = (Date.now() - t0) / 1000;
  if (listed) await F.click('#mp [data-tb]');
  const t1 = Date.now();
  const playing = listed && await waitFor(F, () => net.state === 'playing' && started && net.lastSnap > 0 && countdown === 0, null, 10000);
  const backAt = (Date.now() - t1) / 1000;
  await sleep(2000);
  const owner = await ownerOf(host, info.slot), army = await E(F, () => myArmy);
  const settled = playing ? await lag(host, F) : null, ordered = playing && await quickOrder(host, F);
  check(S, 'D2', dialog === 'beforeunload' && toAi && listed && playing && /^peer/.test(owner || '') && army === info.army && settled != null && settled <= 15 && ordered,
    `a friend reloads mid-battle (the browser asks first: ${dialog || 'no question'}): the computer takes the army (${toAi ? 'yes' : 'no'}); "Take back an army" listed ${r1(listAt)} s after the reload; back in the battle ${r1(backAt)} s after the click, the same army (${army}, host: ${owner}); 2 s later units drawn ${settled} map units from their place (median; target 15); a new order reaches the host (${ordered ? 'yes' : 'no'})`);
  const errs = [host, ...friends].flatMap((p, i) => p.errors.map(e => `page ${i}: ${e}`));
  check(S, 'errors', errs.length === 0, `no script errors on any page (${errs.length})`, errs.length ? errs.slice(0, 5) : undefined);
  await closeAll([host, ...friends]);
}

// ---------- away (issue 48): a friend's page is let go by the room and comes back with its old peer id ----------
// On the site a page past the 10 s grace never comes back with its old peer id: the stand-in gives up on the room for good
// (onClose, "Connection lost"; __net.drop past the grace, or scripts paused as in T5.10). The artifact host's room may let
// a page go and bring it back under the same id, so the test plays the room's part: the friend's entry vanishes (its writes
// held back, as a line that is down) until the host has given the army to the computer, then the page is on the line again
// with the same peer id. It is told it was away too long, goes to the join list and takes the army back, without a reload.
async function away() {
  const S = 'away';
  console.log(`\n${S}: 2 v 2 of four people, a friend's page is let go by the room and takes its army back without a reload`);
  const { host, friends } = await lobby(browser, 3);
  if (!await begin(host, friends)) { check(S, 'setup', false, 'all four pages start the battle'); return; }
  const F = friends[0], info = await E(F, () => ({ slot: net.slot, army: myArmy, peer: myPeer(), loads: performance.timeOrigin }));
  await sleep(3000);
  const t0 = Date.now();
  await E(F, () => { const r = net.room, put = r.presence.bind(r); window.__away = true; window.__put = put; r.presence = patch => window.__away && patch && 'g' in patch ? Promise.resolve() : put(patch); put({ g: null }); });
  const toAi = await waitFor(host, s => { const A = ARMIES.find(a => a.slot === s); return A && A.owner === 'ai' && net.free.includes(s); }, info.slot, 15000);
  const aiAt = (Date.now() - t0) / 1000;
  const listed = await waitFor(F, () => net.state === 'browsing' && /away too long/.test(document.getElementById('mp').textContent) && !!document.querySelector('#mp [data-tb]'), null, 10000);
  const listAt = (Date.now() - t0) / 1000;
  await E(F, () => { window.__away = false; });
  const after = await E(F, () => ({ peer: myPeer(), loads: performance.timeOrigin, msg: document.getElementById('mp').textContent.replace(/\s+/g, ' ').trim().slice(0, 120), end: !document.getElementById('end').classList.contains('hidden') }));
  if (listed) await F.click('#mp [data-tb]');
  const t2 = Date.now();
  const playing = listed && await waitFor(F, () => net.state === 'playing' && started && net.lastSnap > 0 && countdown === 0, null, 10000);
  const backAt = (Date.now() - t2) / 1000;
  await sleep(2000);
  const owner = await ownerOf(host, info.slot), army = await E(F, () => myArmy);
  const settled = playing ? await lag(host, F) : null, ordered = playing && await quickOrder(host, F);
  check(S, 'D2b', toAi && listed && !after.end && after.peer === info.peer && after.loads === info.loads && playing && /^peer/.test(owner || '') && army === info.army && settled != null && settled <= 15 && ordered,
    `a friend's page let go by the room: the computer takes the army after ${r1(aiAt)} s (${toAi ? 'yes' : 'no'}); the page shows the join list after ${r1(listAt)} s (${listed ? 'yes' : 'no'}: "${after.msg}"), same peer id (${after.peer === info.peer ? 'yes' : 'no'}), not reloaded (${after.loads === info.loads ? 'yes' : 'no'}); back in the battle ${r1(backAt)} s after the click, the same army (${army}, host: ${owner}); 2 s later units drawn ${settled} map units from their place (median; target 15); a new order reaches the host (${ordered ? 'yes' : 'no'})`);
  // issue 71: away too long a second time after the take-back: the page is told so again, not that its claim lapsed
  const over2 = playing && await waitFor(host, () => !net.rejoin, null, 20000) && await waitFor(F, () => !net.tbBack, null, 25000);
  const t3 = Date.now();
  if (over2) await E(F, () => { window.__away = true; window.__put({ g: null }); });
  const toAi2 = over2 && await waitFor(host, s => { const A = ARMIES.find(a => a.slot === s); return A && A.owner === 'ai' && net.free.includes(s); }, info.slot, 15000);
  const listed2 = toAi2 && await waitFor(F, () => net.state === 'browsing' && !!document.querySelector('#mp [data-tb]'), null, 10000);
  const list2At = (Date.now() - t3) / 1000;
  const msg2 = listed2 ? await E(F, () => document.getElementById('mp').textContent.replace(/\s+/g, ' ').trim()) : '';
  await E(F, () => { window.__away = false; });
  const away2 = /You were away too long: the computer took over your army\. You can take it back below\./.test(msg2), lapsed2 = /could not be taken back in time/.test(msg2);
  check(S, 'D2c', over2 && toAi2 && listed2 && away2 && !lapsed2,
    `the same page let go a second time after taking its army back: rejoin over and tbBack cleared (${over2 ? 'yes' : 'no'}); the computer takes the army (${toAi2 ? 'yes' : 'no'}); the join list after ${r1(list2At)} s (${listed2 ? 'yes' : 'no'}) says "away too long" (${away2 ? 'yes' : 'no'}), not the lapsed-claim message (${lapsed2 ? 'shown' : 'not shown'}): "${msg2.slice(0, 120)}"`);
  const errs = [host, ...friends].flatMap((p, i) => p.errors.map(e => `page ${i}: ${e}`));
  check(S, 'errors', errs.length === 0, `no script errors on any page (${errs.length})`, errs.length ? errs.slice(0, 5) : undefined);
  await closeAll([host, ...friends]);
}

async function main() {
  build({ test: true });
  relay = await startRelay(opt('port', 8796));
  browser = await chromium.launch();
  try {
    if (want('drops')) await drops();
    if (want('limits')) await limits();
    if (want('slow')) await slow();
    if (want('hidden')) await hidden();
    if (want('reload')) await reload();
    if (want('away')) await away();
  } catch (e) {
    console.log('FAIL  run stopped: ' + (e && e.stack || e)); failed++;
  } finally {
    for (const p of pages) await p.context().close().catch(() => {});
    await browser.close();
    await relay.stop();
    build();
  }
  fs.mkdirSync(path.join(HERE, 'out'), { recursive: true });
  fs.writeFileSync(path.join(HERE, 'out', 'trouble.json'), JSON.stringify(out, null, 1));
  console.log(failed ? `${failed} check(s) failed` : 'all trouble checks passed');
  process.exit(failed ? 1 : 0);
}
await main();
