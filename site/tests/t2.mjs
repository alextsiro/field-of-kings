// Test group T2: the relay (site/worker.js) under `wrangler dev`, with scripted players (TT6). Run from site/ after
// `npm run build`:  node tests/t2.mjs [2.1 2.2 ...] [--minutes=N (T2.2, default 20)] [--rooms-minutes=N (T2.3, default 5)]
// Writes tests/out/t2.json.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startRelay } from './lib/relay.mjs';
import { shimPage, rawPlayer, bigPatch, sleep, pct } from './lib/players.mjs';
process.removeAllListeners('warning');
import { makeHub } from './lib/room.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find(x => x.startsWith('--' + k + '=')); return a ? Number(a.split('=')[1]) : d; };
const only = args.filter(a => /^2\.\d$/.test(a));
const want = id => !only.length || only.includes(id);
const results = {};
let failed = 0;
function check(id, ok, text, data) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  T${id}  ${text}`);
  if (!ok) failed++;
  (results[id] ||= []).push({ ok, text, ...(data ? { data } : {}) });
}
let roomN = 0;
const roomName = () => 'T' + Date.now().toString(36).toUpperCase().slice(-6) + (roomN++);

let relay = await startRelay(8793);
console.log('relay up at ' + relay.url);
try {
  if (want('2.1')) await t21();
  if (want('2.4')) await t24();
  if (want('2.7')) await t27();
  if (want('2.5')) await t25(opt('slow-seconds', 60));
  if (want('2.6')) await t26();
  if (want('2.2')) await load('2.2', 1, opt('minutes', 20));
  if (want('2.3')) await load('2.3', 10, opt('rooms-minutes', 5));
} finally {
  await relay.stop();
}
fs.mkdirSync(path.join(HERE, 'out'), { recursive: true });
fs.writeFileSync(path.join(HERE, 'out', 't2.json'), JSON.stringify(results, null, 1));
console.log(failed ? `${failed} check(s) failed` : 'all T2 checks passed');
process.exit(failed ? 1 : 0);

// ---------- T2.1: the stand-in and relay against lib/room.mjs, call by call ----------
async function t21() {
  const R = roomName();
  const hub = makeHub();
  const site = {}, mock = {}, sockets = {};
  const names = new Map();   // peer id -> page name, for both sides
  async function join(name) {
    const sockList = [];
    const Real = globalThis.WebSocket;
    globalThis.WebSocket = class extends Real { constructor(...a) { super(...a); sockList.push(this); } };
    let page;
    try { page = await shimPage(relay.url, R); } finally { globalThis.WebSocket = Real; }
    site[name] = page.room; sockets[name] = sockList;
    page.room.onPeers(() => {}, () => {});
    mock[name] = hub.join('m-' + name);
    mock[name].onPeers(() => {}, () => {});
    names.set('m-' + name, name);
    await until(() => sockList[0] && sockList[0].readyState === 1);
    names.set(page.room.peers().find(p => p.sameTab).peer, name);
  }
  const view = room => room.peers().map(p => ({ who: names.get(p.peer) || '?' + p.peer, sameTab: p.sameTab, presence: p.presence }))
    .sort((a, b) => a.who < b.who ? -1 : 1);
  const same = () => Object.keys(site).every(n => JSON.stringify(view(site[n])) === JSON.stringify(view(mock[n])));
  async function step(text, fn) {
    await fn();
    hub.flush();
    const ok = await until(same, 3000);
    const detail = ok ? undefined : Object.fromEntries(Object.keys(site).map(n => [n, { site: view(site[n]), mock: view(mock[n]) }]));
    check('2.1', ok, text, detail);
  }
  const both = (name, patch) => Promise.all([site[name].presence(patch).then(() => 'ok', e => 'refused'), mock[name].presence(patch).then(() => 'ok', e => 'refused')]);

  await step('two pages join; each sees both, itself with sameTab', async () => { await join('A'); await join('B'); });
  await step('a presence write reaches the other page', () => both('A', { g: { code: 'ABCD', role: 'host', o: [1, 2] }, snap: { s: 1 } }));
  await step('the second page writes too', () => both('B', { g: { code: 'ABCD', role: 'guest', o: [] } }));
  await step('null clears a key; other keys stay', () => both('A', { snap: null }));
  await step('a key is replaced whole, not merged deeper', () => both('A', { g: { code: 'ABCD', role: 'host' } }));
  await step('undefined clears a key, like null', () => both('B', { pg: [1, 2, 3], g: undefined }));
  await step('a late joiner gets everyone\'s presence', () => join('C'));
  // identity: a peer whose presence did not change comes back as the same object
  const before = site.A.peers().find(p => names.get(p.peer) === 'C');
  const beforeB = site.A.peers().find(p => names.get(p.peer) === 'B');
  await step('a write after the late join', () => both('B', { g: { code: 'ABCD', role: 'guest', o: [[1, 5, 5]] } }));
  const after = site.A.peers().find(p => names.get(p.peer) === 'C');
  const afterB = site.A.peers().find(p => names.get(p.peer) === 'B');
  check('2.1', before === after && beforeB !== afterB, 'an unchanged peer is the same object; a changed one is new');
  const big = { snap: 'x'.repeat(4100) };
  const [rs, rm] = await both('C', big);
  await step('a presence over 4096 bytes is refused, and nothing changes', async () => {});
  check('2.1', rs === 'refused' && rm === 'refused', `over 4096 bytes: site ${rs}, mock ${rm}`);
  const edge = { snap: 'x'.repeat(4096 - JSON.stringify({ snap: '' }).length) };
  const [es, em] = await both('C', edge);
  await step('a presence of exactly 4096 bytes is accepted and passed on', async () => {});
  check('2.1', es === 'ok' && em === 'ok', `exactly 4096 bytes: site ${es}, mock ${em}`);
  await step('a page leaves; the others no longer list it', async () => { sockets.B[0].close(1000); hub.leave('m-B'); delete site.B; delete mock.B; });
  await step('a page clears all its keys; it is still listed with an empty presence', () => both('C', { snap: null, g: null }));
  for (const n of Object.keys(sockets)) for (const s of sockets[n]) try { s.close(1000); } catch { /* closed */ }
}

// ---------- T2.4: limits ----------
async function t24() {
  const R = roomName();
  const host = await rawPlayer(relay.ws, R).ready;
  const friend = await rawPlayer(relay.ws, R).ready;
  let seq = 0, stop = false;
  const stream = (async () => { while (!stop) { host.patch(bigPatch(++seq)); await sleep(100); } })();
  const friendGot = () => friend.got.filter(g => g.m.t === 'p' && g.m.patch.snap).map(g => g.m.patch.snap.s);
  await sleep(1000);

  // a presence over 4096 bytes: refused, connection stays
  const bad = await rawPlayer(relay.ws, R).ready;
  const n0 = friend.got.length;
  bad.patch({ snap: 'y'.repeat(4200) });
  await sleep(500);
  const leaked = friend.got.slice(n0).some(g => g.m.t === 'p' && g.m.peer === bad.id);
  check('2.4', bad.refused === 1 && !bad.closed && !leaked, 'a presence over 4096 bytes is refused; the connection stays; nothing reaches the others',
    { refused: bad.refused, closed: bad.closed, leaked });
  // a message over 8192 bytes: disconnected
  bad.ws.send(JSON.stringify({ t: 'p', patch: { z: 'z'.repeat(9000) } }));
  await until(() => bad.closed, 3000);
  check('2.4', bad.closed && bad.closed.code === 1009, 'a message over 8192 bytes closes the connection (1009)', bad.closed);

  // 100 messages in a second: disconnected
  const flood = await rawPlayer(relay.ws, R).ready;
  for (let i = 0; i < 100; i++) flood.patch({ f: i });
  await until(() => flood.closed, 3000);
  const floodSeen = friend.got.filter(g => g.m.t === 'p' && g.m.peer === flood.id).length;
  check('2.4', flood.closed && flood.closed.code === 4003, `100 messages in a second close the connection (4003); the others saw ${floodSeen} of them before it`, { closed: flood.closed, floodSeen });

  // a 13th connection: refused; nobody hears of it
  const extra = [];
  for (let i = 0; i < 9; i++) extra.push(await rawPlayer(relay.ws, R).ready);   // 2 + 1 (bad, closed) ... count live ones
  await sleep(300);
  const live = () => [host, friend, ...extra].filter(p => !p.closed).length;
  while (live() < 12) extra.push(await rawPlayer(relay.ws, R).ready);
  const n1 = friend.got.length;
  const thirteenth = await rawPlayer(relay.ws, R).ready;
  await sleep(500);
  const heard = friend.got.slice(n1).some(g => g.m.t === 'join' || g.m.t === 'leave');
  check('2.4', thirteenth.closed && thirteenth.closed.code === 4001 && !heard && live() === 12,
    'a 13th connection is closed (4001); the 12 stay; nobody is told of a join or leave', { closed: thirteenth.closed, heard, live: live() });

  // another website: refused before the room
  const status = await upgradeStatus(relay.url + '/room/' + R, 'https://evil.example');
  const statusOwn = await upgradeStatus(relay.url + '/room/' + R, relay.url);
  check('2.4', status === 403 && statusOwn === 101, `a connection from another website gets ${status}; from the site itself ${statusOwn}`);

  stop = true; await stream;
  await sleep(500);
  const s = friendGot();
  const inOrder = s.every((v, i) => i === 0 || v === s[i - 1] + 1);
  check('2.4', inOrder && s.length >= seq - 2 && !friend.closed && !host.closed,
    `meanwhile the host's stream reached the friend whole and in order (${s.length} of ${seq})`);
  for (const p of [host, friend, ...extra]) p.close();
}

// ---------- T2.7: a room left empty ----------
async function t27() {
  const R = roomName();
  const a = await rawPlayer(relay.ws, R).ready, b = await rawPlayer(relay.ws, R).ready;
  a.patch({ g: { secret: 1 } }); b.patch({ g: { secret: 2 } });
  await sleep(300);
  a.close(); b.close();
  await sleep(1500);
  const c = await rawPlayer(relay.ws, R).ready;
  const leftovers = c.hello.peers.filter(p => p.peer !== c.id);
  check('2.7', leftovers.length === 0, `a page joining a room just left empty finds nobody and no presence (${leftovers.length} left over)`);
  c.close();
  // storage: the room never writes; look at what wrangler keeps for the Room class
  await sleep(500);
  const dir = path.join(HERE, '..', '.wrangler', 'state', 'v3', 'do');
  const files = [];
  const walk = d => { if (!fs.existsSync(d)) return; for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else files.push({ f: path.relative(dir, p), bytes: fs.statSync(p).size }); } };
  walk(dir);
  const sqlite = files.filter(f => /\.sqlite$/.test(f.f));
  const rows = await storedRows(sqlite.map(f => path.join(dir, f.f)));
  check('2.7', rows === 0, `nothing stored: ${sqlite.length} room database file(s) on disk, ${rows} row(s) of data in them`, { files });
}

// ---------- T2.5: a friend who reads slowly (W4; fixed by step 3.5: the relay holds back what it has not read) ----------
// The slow friend takes in at most 20 KB a second (a lane in front of its message handler, as a slow line would be);
// the host sends a 3.4 KB snapshot every 0.1 s (34 KB a second). Measured: the other friends' delay, and how old the
// newest snapshot the slow friend has read is, over the run.
async function t25(seconds) {
  const R = roomName();
  const host = await rawPlayer(relay.ws, R).ready;
  const fast = [await rawPlayer(relay.ws, R).ready, await rawPlayer(relay.ws, R).ready];
  const slow = await rawPlayer(relay.ws, R, { ack: true }).ready;   // it says what it has read, as every page does since step 3.5
  const ages = [];
  let freeAt = performance.now(), newest = null;
  const handler = slow.ws.onmessage;
  slow.ws.onmessage = e => {
    const now = performance.now();
    freeAt = Math.max(freeAt, now) + Buffer.byteLength(e.data) / 20000 * 1000;
    setTimeout(() => { handler(e); const g = slow.got[slow.got.length - 1]; const snap = g && (g.m.patch && g.m.patch.snap || g.m.presence && g.m.presence.snap); if (snap) newest = snap.sent; }, freeAt - now);
  };
  let seq = 0;
  const timer = setInterval(() => host.patch(bigPatch(++seq)), 100);
  const sampler = setInterval(() => { if (newest != null) ages.push(performance.now() - newest); }, 1000);
  await sleep(seconds * 1000);
  clearInterval(timer); clearInterval(sampler);
  await sleep(500);
  const delays = fast.flatMap(p => p.got.filter(g => g.m.t === 'p' && g.m.patch.snap).map(g => g.at - g.m.patch.snap.sent));
  const p95 = pct(delays, 0.95);
  const first = ages.slice(0, 5), last = ages.slice(-5);
  const avg = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const growing = avg(last) > avg(first) + 1000;
  const data = { seconds, othersP95Ms: +p95.toFixed(1), slowAgeStartMs: Math.round(avg(first)), slowAgeEndMs: Math.round(avg(last)), samples: ages.length };
  check('2.5', p95 <= 30, `the other friends' delay stays within target while one friend reads slowly: ${p95.toFixed(1)} ms for 95 in 100`, data);
  check('2.5', !growing, `the slow friend's newest snapshot is ${data.slowAgeStartMs} ms old at the start and ${data.slowAgeEndMs} ms after ${seconds} s (target: steady, no growing queue)`, data);
  for (const p of [host, ...fast, slow]) p.close();
}

// ---------- T2.6: the relay restarted during a battle (as on every deploy; Phase 3 step 3.7 fixes it) ----------
async function t26() {
  const R = roomName();
  const a = await shimPage(relay.url, R), b = await shimPage(relay.url, R);
  const closed = { a: 0, b: 0 };
  a.room.onPeers(() => {}, () => { closed.a++; }); b.room.onPeers(() => {}, () => { closed.b++; });
  await a.room.presence({ g: { role: 'host', code: 'ABCD' } }); await b.room.presence({ g: { role: 'guest', code: 'ABCD' } });
  await until(() => a.room.peers().length === 2 && b.room.peers().length === 2 && b.room.peers().some(p => !p.sameTab && p.presence.g));
  const ids = [a, b].map(x => x.room.peers().find(p => p.sameTab).peer);
  const t0 = Date.now();
  await relay.stop();
  relay = await startRelay(8793);
  const restartMs = Date.now() - t0;
  const back = await until(() => {
    const pa = a.room.peers(), pb = b.room.peers();
    return pa.length === 2 && pb.length === 2 && pa.find(p => p.sameTab).peer === ids[0] && pb.find(p => p.sameTab).peer === ids[1]
      && pb.some(p => p.peer === ids[0] && p.presence.g) && pa.some(p => p.peer === ids[1] && p.presence.g);
  }, 10000);
  check('2.6', back && !closed.a && !closed.b,
    `after a relay restart (${(restartMs / 1000).toFixed(1)} s) both pages are back in the room within 10 s with the same peer ids and presence: ${back ? 'yes' : 'no'}; pages told the room closed: ${closed.a + closed.b} [for 3.7]`,
    { restartMs, back, closed });
}

// ---------- T2.2 and T2.3: load ----------
async function load(id, rooms, minutes) {
  const ms = minutes * 60000;
  console.log(`T${id}: ${rooms} room(s) of 8 players for ${minutes} min ...`);
  const all = [];
  for (let r = 0; r < rooms; r++) {
    const R = roomName();
    const ps = [];
    for (let i = 0; i < 8; i++) ps.push(await rawPlayer(relay.ws, R).ready);
    all.push({ R, ps });
  }
  const t0 = performance.now();
  const timers = [];
  for (const { R, ps } of all) {
    const [host, ...friends] = ps;
    let s = 0;
    timers.push(setInterval(() => { const p = bigPatch(++s); p.snap.room = R; host.patch(p); }, 100));
    friends.forEach((f, i) => { let o = 0; timers.push(setInterval(() => f.patch({ g: { o: [++o, performance.now()], room: R } }), 700 + i * 90)); });
  }
  while (performance.now() - t0 < ms) await sleep(1000);
  timers.forEach(clearInterval);
  await sleep(1500);
  let lost = 0, disorder = 0, wrongRoom = 0, got = 0, closed = 0, sent = 0;
  const delays = [];
  for (const { R, ps } of all) {
    const host = ps[0];
    for (const p of ps) {
      if (p.closed) closed++;
      const seqs = new Map();   // sender -> last seq
      for (const { at, m } of p.got) {
        if (m.t !== 'p') continue;
        const snap = m.patch.snap, g = m.patch.g;
        const room = snap ? snap.room : g && g.room;
        if (room !== R) wrongRoom++;
        const seq = snap ? snap.s : g && g.o[0], sentAt = snap ? snap.sent : g && g.o[1];
        const last = seqs.get(m.peer) || 0;
        if (seq !== last + 1) { if (seq <= last) disorder++; else lost += seq - last - 1; }
        seqs.set(m.peer, Math.max(last, seq));
        got++;
        if (snap) delays.push(at - sentAt);
      }
      if (p !== host) sent += (p.got.filter(x => x.m.t === 'p' && x.m.peer === host.id).length);
    }
  }
  const p95 = pct(delays, 0.95), p50 = pct(delays, 0.5), worst = delays.reduce((m, d) => d > m ? d : m, -Infinity);
  const data = { rooms, minutes, messagesReceived: got, snapshotsReceived: delays.length, lost, disorder, wrongRoom, closed,
    delayMs: { median: +p50.toFixed(1), p95: +p95.toFixed(1), worst: +worst.toFixed(1) } };
  check(id, lost === 0 && disorder === 0 && wrongRoom === 0 && closed === 0 && p95 <= 30,
    `${rooms} room(s) × 8 players, ${minutes} min: ${got} messages, lost ${lost}, out of order ${disorder}, wrong room ${wrongRoom}, dropped ${closed}; host's snapshots delayed ${p50.toFixed(1)} ms median, ${p95.toFixed(1)} ms for 95 in 100, ${worst.toFixed(1)} worst`, data);
  for (const { ps } of all) for (const p of ps) p.close();
}

// ---------- helpers ----------
async function until(fn, ms = 5000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(25); } return !!fn(); }

function upgradeStatus(url, origin) {
  return new Promise(resolve => {
    const u = new URL(url);
    const req = http.request({ host: u.hostname, port: u.port, path: u.pathname, headers: {
      Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', Origin: origin } });
    req.on('upgrade', (res, sock) => { sock.destroy(); resolve(101); });
    req.on('response', res => { res.resume(); resolve(res.statusCode); });
    req.on('error', () => resolve(0));
    req.end();
  });
}

// Counts rows in the rooms' SQLite files, leaving out SQLite's, Cloudflare's and the local dev tool's own bookkeeping (miniflare notes each object's name in __miniflare_do_name, on this computer only).
async function storedRows(files) {
  if (!files.length) return 0;
  let DatabaseSync;
  try { ({ DatabaseSync } = await import('node:sqlite')); } catch { return files.length ? -1 : 0; }
  let n = 0;
  for (const f of files) {
    const db = new DatabaseSync(f, { readOnly: true });
    try {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE '__miniflare_%'").all();
      for (const { name } of tables) n += db.prepare(`SELECT COUNT(*) AS c FROM "${name.replace(/"/g, '""')}"`).get().c;
    } finally { db.close(); }
  }
  return n;
}
