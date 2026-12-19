// Unit tests for the relay (site/worker.js) and the stand-in (site/room-shim.js), issue 7: npm run test:relay-unit.
// No wrangler dev, no network, no real time: both run in plain Node with hand-made stand-ins, in a few seconds.
//
// Why plain Node and not @cloudflare/vitest-pool-workers: that pool runs the Worker inside workerd, the real runtime,
// which is closer to production, but (1) it brings vitest and the pool as new dev dependencies; (2) its coverage goes
// through vitest's istanbul instrumentation, not V8's block coverage, so it would not join the report of
// tests/coverage.mjs, which reads NODE_V8_COVERAGE; (3) the drop-out cases need 10 s and 15 s to pass, which a fake
// clock does at once but the real runtime would have to wait for. The real runtime is still tested end to end by
// npm run test:relay (t2.mjs, against wrangler dev). Here the Worker is imported as the file it is (so V8 names it
// site/worker.js), with `cloudflare:workers` resolved to a two-line stand-in by a module hook, and the Durable Object's
// context (acceptWebSocket, getWebSockets, attachments, the auto-answered ping), WebSocketPair and Response are faked.
// The stand-in runs through new Function with //# sourceURL=site/room-shim.js, as tests/lib/players.mjs does, with a
// fake WebSocket, window, timers and clock.
//
// Every check prints PASS or FAIL; the script exits 1 when any failed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T0 = Date.now();
let failed = 0, passed = 0;
function check(group, ok, text, got) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${group}  ${text}${!ok && got !== undefined ? '   got: ' + JSON.stringify(got) : ''}`);
  if (ok) passed++; else failed++;
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- a fake clock with timers (both parts use one per test) ----------
function makeClock(start = 1_700_000_000_000) {
  const c = { now: start, timers: [], id: 0 };
  c.setTimeout = (fn, ms) => { const id = ++c.id; c.timers.push({ at: c.now + Math.max(0, +ms || 0), fn, id }); return id; };
  c.setInterval = (fn, ms) => { const id = ++c.id; const t = { at: c.now + ms, fn, id, every: ms }; c.timers.push(t); return id; };
  c.clearTimeout = c.clearInterval = id => { const i = c.timers.findIndex(t => t.id === id); if (i >= 0) c.timers.splice(i, 1); };
  c.advance = ms => {
    const end = c.now + ms;
    for (;;) {
      c.timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const t = c.timers[0];
      if (!t || t.at > end) break;
      c.now = t.at;
      if (t.every) t.at += t.every; else c.timers.shift();
      t.fn();
    }
    c.now = end;
  };
  return c;
}

// =====================================================================================================================
// The relay
// =====================================================================================================================
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === 'cloudflare:workers') return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
    return next(spec, ctx);
  },
});

class FakeWS {
  constructor() { this.inbox = []; this.closed = null; this.att = null; this.other = null; this.accepted = false; this.pingedAt = 0; }
  send(m) { if (this.closed) throw new Error('closed'); this.other.inbox.push(m); }
  close(code, reason) {
    if (this.closed) return;
    this.closed = { code, reason };
    if (this.other && !this.other.closed) this.other.closed = { code, reason };
  }
  accept() { this.accepted = true; }
  serializeAttachment(v) {
    const s = JSON.stringify(v);
    if (s && s.length > 16384) throw new Error('attachment over 16,384 bytes');
    this.att = v == null ? null : structuredClone(v);
  }
  deserializeAttachment() { return this.att == null ? null : structuredClone(this.att); }
}
const saved = { Response: globalThis.Response, WebSocketPair: globalThis.WebSocketPair, Pair: globalThis.WebSocketRequestResponsePair,
  now: Date.now, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
let clock = makeClock();
globalThis.WebSocketPair = class { constructor() { const a = new FakeWS(), b = new FakeWS(); a.other = b; b.other = a; this[0] = a; this[1] = b; } };
globalThis.WebSocketRequestResponsePair = class { constructor(request, response) { this.request = request; this.response = response; } };
// Node's own Response refuses status 101
globalThis.Response = class { constructor(body, init = {}) { this.body = body; this.status = init.status ?? 200; this.webSocket = init.webSocket; this.headers = init.headers || {}; } };
Date.now = () => clock.now;
globalThis.setTimeout = (fn, ms) => clock.setTimeout(fn, ms);
globalThis.clearTimeout = id => clock.clearTimeout(id);

const worker = await import(pathToFileURL(path.join(SITE, 'worker.js')).href);
const { Room, LIMITS } = worker;

function makeCtx() {
  const list = [];
  return {
    list, auto: null,
    acceptWebSocket(ws) { ws.hibernatable = true; list.push(ws); },
    getWebSockets() { return list.filter(w => !w.closed); },
    setWebSocketAutoResponse(pair) { this.auto = pair; },
    getWebSocketAutoResponseTimestamp(ws) { return ws.pingedAt ? new Date(ws.pingedAt) : null; },
  };
}
const headers = h => ({ get: k => { const f = Object.keys(h).find(x => x.toLowerCase() === k.toLowerCase()); return f ? h[f] : null; } });

// A fresh room on its own clock. join(query) is a page connecting; the returned player sends and reads like a page.
// env: the room's bindings (DIRECTORY for the public list); id and ip: its room id and the pages' address; keepClock: the
// rooms of one test of the list share one clock
function newRoom(env = {}, { id = 'ABCD', ip = '', keepClock = false } = {}) {
  if (!keepClock) clock = makeClock();
  const ctx = makeCtx();
  ctx.storage = { alarm: null, setAlarm(t) { this.alarm = t; } };
  const R = { ctx, room: new Room(ctx, env) };
  R.join = async (q = '') => {
    const res = await R.room.fetch({ url: `https://fok.test/room/${id}` + (q ? '?' + q : ''), headers: headers({ Upgrade: 'websocket', ...(ip ? { 'CF-Connecting-IP': ip } : {}) }) });
    clock.advance(1);   // pages join one after another (the room orders peers by join time)
    return player(R, res);
  };
  return R;
}
function player(R, res) {
  const client = res.webSocket, server = client.other;
  const p = { res, client, server, read: 0 };
  p.all = () => client.inbox.map(m => m === 'pong' ? m : JSON.parse(m));
  p.take = () => { const n = p.all().slice(p.read); p.read = client.inbox.length; return n; };   // messages since the last take
  p.hello = () => p.all().find(m => m.t === 'hello');
  p.id = () => (p.hello() || {}).you;
  p.send = async m => {
    if (server.closed) return;
    // the runtime answers the auto-response pair itself, without calling the room
    if (R.ctx.auto && m === R.ctx.auto.request) { server.pingedAt = clock.now; client.inbox.push(R.ctx.auto.response); return; }
    await R.room.webSocketMessage(server, m);
    // a close made by the room reaches the page, whose answer the runtime hands back to webSocketClose
    if (server.closed && !server.told) { server.told = true; await R.room.webSocketClose(server, server.closed.code, server.closed.reason); }
  };
  p.patch = (patch, extra) => p.send(JSON.stringify({ t: 'p', patch, ...extra }));
  p.close = async (code = 1000) => { client.closed = { code }; server.told = true; await R.room.webSocketClose(server, code, ''); };
  return p;
}

async function relayTests() {
  const G = 'relay';
  // ---- hello, join, patch, leave ----
  {
    const R = newRoom();
    const a = await R.join();
    check(G, R.ctx.list.length === 1 && a.server.hibernatable && a.res.status === 101, 'a page is accepted with the Hibernation API (status 101)');
    const ha = a.hello();
    check(G, ha && /^p[0-9a-f]{12}$/.test(ha.you) && eq(ha.peers, [{ peer: ha.you, presence: {} }]), 'hello names the page (p + 12 hex) and lists it alone', ha);
    await a.patch({ x: 1, y: 'two' });
    const b = await R.join();
    const hb = b.hello();
    check(G, hb && eq(hb.peers, [{ peer: a.id(), presence: { x: 1, y: 'two' } }, { peer: b.id(), presence: {} }]), 'hello lists the peers already there, oldest first, with their presence', hb);
    check(G, eq(a.take().slice(1), [{ t: 'join', peer: b.id() }]), 'the others are told of a join');
    b.take();
    await a.patch({ x: null, z: [1, 2] });
    check(G, eq(b.take(), [{ t: 'p', peer: a.id(), patch: { x: null, z: [1, 2] } }]), 'a presence patch is passed on to the others as sent');
    check(G, a.take().length === 0, 'the sender does not get its own patch back');
    const c = await R.join();
    check(G, eq(c.hello().peers[0].presence, { y: 'two', z: [1, 2] }), 'patches merge by top-level key and null clears a key', c.hello().peers[0]);
    b.take(); a.take();
    await c.close(1000);
    check(G, eq(a.take(), [{ t: 'leave', peer: c.id() }]) && eq(b.take(), [{ t: 'leave', peer: c.id() }]), 'a normal close is told to the others at once as leave');
    // whole presence (`all`, sent on every connect) replaces and travels as {t:'s'}
    await a.patch({ only: 1 }, { all: true });
    check(G, eq(b.take(), [{ t: 's', peer: a.id(), presence: { only: 1 } }]), 'a whole presence (all) replaces the old one and is passed on as {t:\'s\'}');
    // what is not a presence patch is ignored, and the connection stays
    for (const m of ['not json', JSON.stringify({ t: 'x', patch: {} }), JSON.stringify({ t: 'p', patch: [1] }), JSON.stringify({ t: 'p' }), 'null', 'a0'])
      await a.send(m);
    await R.room.webSocketMessage(a.server, new ArrayBuffer(4));
    check(G, b.take().length === 0 && !a.server.closed, 'other messages (not JSON, other types, arrays, binary, a0) are ignored and the connection stays');
    // the room wakes from hibernation knowing everyone's presence (kept on the connections)
    R.room = new Room(R.ctx, {});
    const d = await R.join();
    check(G, eq(d.hello().peers.map(p => p.presence), [{ only: 1 }, {}, {}]), 'after hibernation (a new Room object) a new page still gets everyone\'s presence', d.hello().peers);
    // an error ends the connection like an abnormal close without a key: leave at once
    a.take();
    await R.room.webSocketError(d.server);
    check(G, eq(a.take(), [{ t: 'leave', peer: d.id() }]), 'a socket error is a leave');
  }
  // ---- every limit, pinned (other checks compare against LIMITS, so a changed value would move them too) ----
  check(G, eq(LIMITS, { peers: 12, presence: 4096, message: 8192, rate: 30, burst: 60, window: 32768, grace: 10000, silent: 15000 }),
    'the limits are exactly 12 peers, 4,096 presence, 8,192 message, 30/s, burst 60, 32 KB window, 10 s grace, 15 s silence', LIMITS);
  // ---- the 10 s grace at its edge ----
  {
    const R = newRoom();
    const a = await R.join('peer=p0000000000e1&key=cccccccccccccccc'), b = await R.join();
    b.take();
    await a.close(1006);
    clock.advance(9999);
    const at9999 = b.take();
    clock.advance(2);
    const at10001 = b.take();
    check(G, at9999.length === 0 && eq(at10001, [{ t: 'leave', peer: 'p0000000000e1' }]), 'a dropped page with a key: nothing told at 9,999 ms, the leave at 10,001 ms', [at9999, at10001]);
  }
  // ---- the 15 s silence at its edge (the room checks on the next message, at most every 2 s) ----
  for (const [wait, closes] of [[14999, false], [15001, true]]) {
    const R = newRoom();
    const t0 = clock.now;
    const a = await R.join(), b = await R.join();
    clock.advance(t0 + wait - clock.now);
    await b.send('{}');
    check(G, closes ? a.client.closed && a.client.closed.code === 4901 : !a.client.closed,
      `a page silent ${wait.toLocaleString('en')} ms ${closes ? 'is closed with 4901' : 'stays open'} at the next message`, a.client.closed);
  }
  // ---- ping ----
  {
    const R = newRoom();
    const a = await R.join();
    check(G, R.ctx.auto && R.ctx.auto.request === 'ping' && R.ctx.auto.response === 'pong', 'the room registers ping/pong as an automatic answer (no wake-up)', R.ctx.auto);
    await a.send('ping');
    check(G, a.all().at(-1) === 'pong', '`ping` is answered with `pong`');
  }
  // ---- named peer id ----
  {
    const R = newRoom();
    const a = await R.join('peer=p0123456789ab');
    check(G, a.id() === 'p0123456789ab', 'a page may name its peer id (?peer=p + 12 hex)', a.id());
    const b = await R.join('peer=p0123456789ab');
    check(G, b.id() !== 'p0123456789ab' && /^p[0-9a-f]{12}$/.test(b.id()), 'a taken id gets a new one', b.id());
    const c = await R.join('peer=P0123456789AB');
    const d = await R.join('peer=p01234');
    check(G, /^p[0-9a-f]{12}$/.test(c.id()) && c.id() !== 'p0123456789ab' && /^p[0-9a-f]{12}$/.test(d.id()) && d.id() !== 'p01234', 'a malformed id gets a new one');
  }
  // ---- 12 connections ----
  {
    const R = newRoom();
    const ps = [];
    for (let i = 0; i < LIMITS.peers; i++) ps.push(await R.join());
    for (const p of ps) p.take();
    const extra = await R.join();
    check(G, LIMITS.peers === 12 && ps.every(p => !p.client.closed) && ps.length === 12, 'twelve pages are let in');
    check(G, extra.client.closed && extra.client.closed.code === 4001 && extra.res.status === 101 && !extra.hello(), 'the 13th connection is closed with 4001 (and gets no hello)', extra.client.closed);
    check(G, ps.every(p => p.take().length === 0), 'the others hear nothing of a refused page');
    await ps[0].close(1000);
    const again = await R.join();
    check(G, !again.client.closed && again.hello(), 'once one leaves, a new page gets in');
  }
  // ---- presence over 4,096 bytes ----
  {
    const R = newRoom();
    const a = await R.join(), b = await R.join();
    b.take();
    await a.patch({ big: 'a'.repeat(4000) });
    check(G, b.take().length === 1, 'a presence of 4,010 bytes is passed on');
    // 2,100 two-byte characters: under 4,096 characters but over 4,096 bytes
    await a.patch({ big: 'é'.repeat(2100) });
    const refused = a.take().filter(m => m.t === 'refused');
    check(G, refused.length === 1 && /4096/.test(refused[0].why), 'a presence over 4,096 bytes (counted in UTF-8) is refused with {t:\'refused\'}', refused);
    check(G, !a.server.closed && !a.client.closed && b.take().length === 0, 'the refused patch is not passed on and the connection stays');
    const c = await R.join();
    check(G, c.hello().peers[0].presence.big === 'a'.repeat(4000), 'the room keeps the presence from before the refused patch');
  }
  // ---- message over 8,192 bytes ----
  {
    const R = newRoom();
    const a = await R.join(), b = await R.join();
    await a.send('x'.repeat(LIMITS.message));
    check(G, LIMITS.message === 8192 && !a.client.closed, 'a message of exactly 8,192 characters is taken');
    await b.send('x'.repeat(8193));
    check(G, b.client.closed && b.client.closed.code === 1009, 'a message over 8,192 is closed with 1009', b.client.closed);
  }
  // ---- rate: 30 a second, bursts to 60 ----
  {
    const R = newRoom();
    const a = await R.join(), b = await R.join();
    for (let i = 0; i < 60; i++) await a.patch({ i });
    check(G, !a.client.closed, 'a burst of 60 messages at once is let through');
    await a.patch({ i: 60 });
    check(G, a.client.closed && a.client.closed.code === 4003, 'the 61st at the same moment is closed with 4003', a.client.closed);
    for (let i = 0; i < 60; i++) await b.patch({ i });
    clock.advance(1000);
    for (let i = 0; i < 30; i++) await b.patch({ i });
    check(G, !b.client.closed, 'a second later 30 more are let through (30 a second)');
    await b.patch({ i: 31 });
    check(G, b.client.closed && b.client.closed.code === 4003, 'and the next one is closed with 4003', b.client.closed);
    const c = await R.join();
    for (let s = 0; s < 40; s++) { for (let i = 0; i < 30; i++) await c.patch({ i }); clock.advance(1000); }
    check(G, !c.client.closed, '30 a second, held for 40 seconds, is never closed');
  }
  // ---- flow control ----
  {
    const R = newRoom();
    const a = await R.join(), slow = await R.join('ack=1'), plain = await R.join();
    a.take(); slow.take(); plain.take();
    const patch = s => ({ s, rows: 'r'.repeat(3000) });
    for (let s = 1; s <= 16; s++) await a.patch(patch(s));
    const got = slow.take();
    const sent = got.reduce((n, m) => n + JSON.stringify(m).length, 0);
    check(G, got.length === 11 && got.every(m => m.t === 'p') && sent > LIMITS.window && sent - JSON.stringify(got.at(-1)).length <= LIMITS.window,
      'a page with ?ack=1 is sent patches until more than 32 KB is unread, then held back', { n: got.length, sent });
    check(G, plain.take().length === 16, 'a page without ?ack=1 gets every patch');
    await slow.send('a100');
    check(G, slow.take().length === 0, 'a receipt that leaves more than 32 KB unread sends nothing');
    await slow.send('a' + 20000);
    const caught = slow.take();
    check(G, caught.length === 1 && caught[0].t === 's' && caught[0].peer === a.id() && caught[0].presence.s === 16,
      'once it has read enough, it gets the sender\'s whole newest presence once, as {t:\'s\'}', caught.map(m => [m.t, m.presence && m.presence.s]));
    await a.patch(patch(17));
    check(G, eq(slow.take().map(m => [m.t, m.patch && m.patch.s]), [['p', 17]]), 'then patches flow again');
    // hold back two senders: each one's newest whole presence, once
    const b = await R.join();
    b.take(); a.take(); slow.take();
    for (let s = 18; s <= 30; s++) { await a.patch(patch(s)); await b.patch({ hp: s }); }
    slow.take();
    await slow.send('a' + 60000);
    const both = slow.take();
    check(G, both.length === 2 && both.every(m => m.t === 's') && eq(both.map(m => m.peer).sort(), [a.id(), b.id()].sort())
      && both.find(m => m.peer === a.id()).presence.s === 30 && both.find(m => m.peer === b.id()).presence.hp === 30,
      'two senders held back: each one\'s newest presence once', both.map(m => [m.t, m.peer]));
  }
  // ---- drop-outs: the place kept 10 s for ?peer=&key= ----
  {
    const R = newRoom();
    const id = 'p00000000000a', key = '0123456789abcdef';
    const a = await R.join(`peer=${id}&key=${key}&ack=1`), b = await R.join();
    await a.patch({ army: 3 });
    b.take();
    await a.close(1006);
    check(G, b.take().length === 0, 'an abnormal close with a key is not told to the others at once');
    clock.advance(5000);
    const a2 = await R.join(`peer=${id}&key=${key}&ack=1`);
    check(G, a2.id() === id && eq(a2.hello().peers.find(p => p.peer === id).presence, { army: 3 }), 'the same id and key within 10 s take the place back with its presence', a2.hello());
    await b.send('ping');
    clock.advance(10000);
    await b.send('ping');
    check(G, b.take().filter(m => m !== 'pong').length === 0, 'the others hear neither a join nor a leave');
    await a2.close(1006);
    const wrong = await R.join(`peer=${id}&key=fedcba9876543210`);
    check(G, wrong.id() !== id && !wrong.client.closed, 'a wrong key does not get the kept place (a new id instead)', wrong.id());
    check(G, eq(b.take(), [{ t: 'join', peer: wrong.id() }]), 'the others see only the newcomer join');
    clock.advance(LIMITS.grace + 1);
    await b.send('ping');   // b pings, as pages do every 5 s, so it is not taken for silent
    check(G, eq(b.take().filter(m => m !== 'pong'), [{ t: 'leave', peer: id }]), 'after 10 s without return the others are told it left');
    const late = await R.join(`peer=${id}&key=${key}`);
    check(G, late.id() === id && eq(late.hello().peers.find(p => p.peer === id).presence, {}), 'after the 10 s the id is free again but the presence is gone');
    // a page coming back while its old connection still looks open: the old one is replaced
    b.take();
    const id2 = 'p00000000000b', key2 = 'aaaaaaaaaaaaaaaa';
    const c = await R.join(`peer=${id2}&key=${key2}`);
    await c.patch({ v: 1 });
    b.take();
    const c2 = await R.join(`peer=${id2}&key=${key2}`);
    check(G, c2.id() === id2 && c2.hello().peers.filter(p => p.peer === id2).length === 1 && c2.hello().peers.find(p => p.peer === id2).presence.v === 1,
      'a new connection with the same id and key replaces one that still looks open', c2.hello().peers);
    await c.patch({ v: 2 });
    check(G, c.client.closed && c.client.closed.code === 4000, 'the replaced connection is closed with 4000 when it speaks', c.client.closed);
    check(G, b.take().length === 0, 'and the others notice nothing');
    // without a key, an abnormal close is a leave at once; a kept place counts against the 12
    const n = await R.join();
    b.take();
    await n.close(1006);
    check(G, eq(b.take(), [{ t: 'leave', peer: n.id() }]), 'without a key an abnormal close is a leave at once', b.all().slice(-3));
    check(G, !b.client.closed, 'a page that only pings is never taken for silent');
  }
  {
    const R = newRoom();
    const key = 'bbbbbbbbbbbbbbbb';
    const ps = [];
    for (let i = 0; i < 12; i++) ps.push(await R.join(`peer=p${String(i).padStart(12, '0')}&key=${key}`));
    await ps[0].close(1006);
    const other = await R.join();
    check(G, other.client.closed && other.client.closed.code === 4001, 'a place kept after a drop-out counts against the 12 (a stranger gets 4001)', other.client.closed);
    const back = await R.join(`peer=p000000000000&key=${key}`);
    check(G, !back.client.closed && back.id() === 'p000000000000', 'while the page that dropped out gets back in');
  }
  // ---- a silent page ----
  {
    const R = newRoom();
    const a = await R.join(), b = await R.join(), c = await R.join();
    a.take(); b.take();
    clock.advance(10000);
    await c.send('ping');   // c's pings keep it, though it sends nothing else
    clock.advance(6000);
    await c.send('ping');
    await b.patch({ k: 1 });
    check(G, a.client.closed && a.client.closed.code === 4901, 'a page silent for 15 s (no message, no ping) is closed with 4901', a.client.closed);
    check(G, !b.client.closed && !c.client.closed, 'pages that spoke or pinged are kept');
    check(G, b.take().some(m => m.t === 'leave' && m.peer === a.id()), 'the others are told the silent page left');
  }
  // ---- webSocketClose answers with the code it got ----
  {
    const R = newRoom();
    const a = await R.join(), b = await R.join();
    await R.room.webSocketClose(a.server, 4005, 'bye');
    await R.room.webSocketClose(b.server, 1006, '');
    check(G, a.server.closed.code === 4005 && b.server.closed.code === undefined, 'the close is answered with the page\'s code (none for 1006)', [a.server.closed, b.server.closed]);
  }
  // ---- the Worker's own fetch: origin, address, PRETEND_FULL, daily limit ----
  {
    clock = makeClock();
    const asked = [];
    const env = { ROOMS: { getByName: name => ({ fetch: async () => { asked.push(name); return new Response(null, { status: 101 }); } }) } };
    const go = (url, h = {}, e = env) => worker.default.fetch({ url, headers: headers({ Upgrade: 'websocket', ...h }) }, e);
    let r = await go('https://fok.test/room/abcd23', { Origin: 'https://evil.test' });
    check(G, r.status === 403 && asked.length === 0, 'another origin gets 403', r.status);
    r = await go('https://fok.test/room/abcd23', { Origin: 'https://fok.test' });
    check(G, r.status === 101 && eq(asked, ['ABCD23']), 'the site\'s own origin reaches the room, its id in capitals', asked);
    r = await go('https://fok.test/room/K7QD2M');
    check(G, r.status === 101 && asked.at(-1) === 'K7QD2M', 'a client with no Origin is let in');
    r = await go('https://fok.test/room/ab');
    const r2 = await go('https://fok.test/other');
    check(G, r.status === 404 && r2.status === 404, 'other addresses get 404');
    r = await worker.default.fetch({ url: 'https://fok.test/room/K7QD2M', headers: headers({}) }, env);
    check(G, r.status === 426, 'a room without a WebSocket upgrade gets 426');
    r = await go('https://fok.test/room/K7QD2M', {}, { ...env, PRETEND_FULL: '1' });
    check(G, r.status === 101 && r.webSocket.closed && r.webSocket.closed.code === 4002 && r.webSocket.other.accepted, 'PRETEND_FULL=1 closes the connection with 4002', r.webSocket.closed);
    const failing = msg => ({ ROOMS: { getByName: () => ({ fetch: async () => { throw new Error(msg); } }) } });
    r = await go('https://fok.test/room/K7QD2M', {}, failing('Exceeded allowed volume of requests in Durable Objects free tier'));
    check(G, r.webSocket.closed && r.webSocket.closed.code === 4002, 'a room refused for the daily allowance closes with 4002', r.webSocket.closed);
    r = await go('https://fok.test/room/K7QD2M', {}, failing('something else'));
    check(G, r.webSocket.closed && r.webSocket.closed.code === 1011, 'any other failure closes with 1011', r.webSocket.closed);
  }
  // ---- visitor counts (issue 30): the Counts object, the rooms' counting, page views and GET /stats ----
  await countsTests();
}

// A Durable Object's storage with the calls Counts uses (get, put, delete of a list, list with prefix/end/reverse/limit).
function fakeStorage() {
  const m = new Map();
  return {
    m,
    async get(k) { return m.has(k) ? structuredClone(m.get(k)) : undefined; },
    async put(k, v) { m.set(k, structuredClone(v)); },
    async delete(keys) { let n = 0; for (const k of [].concat(keys)) n += m.delete(k) ? 1 : 0; return n; },
    async list({ prefix = '', end, reverse = false, limit = Infinity } = {}) {
      let keys = [...m.keys()].filter(k => k.startsWith(prefix) && (end === undefined || k < end)).sort();
      if (reverse) keys.reverse();
      return new Map(keys.slice(0, limit).map(k => [k, structuredClone(m.get(k))]));
    },
  };
}
const settle = () => new Promise(r => saved.setTimeout(r, 0));

async function countsTests() {
  const G = 'counts';
  const { Counts, COUNTS, dayOf, viewsReset } = worker;
  check(G, eq(COUNTS, { keep: 400, show: 90, flush: 10000, statsCache: 60000, most: 1000000 }),
    'the counting limits are exactly 400 days kept, 90 shown, views sent on every 10 s, /stats kept 60 s, at most 1,000,000 at once', COUNTS);
  // ---- the Counts object ----
  {
    clock = makeClock();
    const st = fakeStorage(), C = new Counts({ storage: st }, {});
    check(G, await C.add('2026-12-16', { views: 3 }) && await C.add('2026-12-16', { rooms: 1 }) && await C.add('2026-12-16', { joins: 2, views: 1 }),
      'views, rooms and friends joined are added to the day');
    check(G, eq(st.m.get('d:2026-12-16'), { views: 4, rooms: 1, joins: 2 }), 'one record a day, the totals added up', st.m.get('d:2026-12-16'));
    await C.add('2026-12-17', { views: 1, ip: '203.0.113.9', ua: 'Mozilla', peer: 'p0123456789ab' });
    check(G, eq(st.m.get('d:2026-12-17'), { views: 1, rooms: 0, joins: 0 }) && eq([...st.m.keys()], ['d:2026-12-16', 'd:2026-12-17']),
      'nothing but the three totals is stored, whatever else is passed (no address, browser or id)', [...st.m]);
    const bad = [['2026-12-16', { views: 0 }], ['2026-12-16', { views: -1 }], ['2026-12-16', { views: 1.5 }], ['2026-12-16', { views: '1' }],
      ['2026-12-16', { views: COUNTS.most + 1 }], ['2026-12-16', { other: 1 }], ['2026-12-16', null], ['16-12-2026', { views: 1 }], [12, { views: 1 }],
      ['2026-12-16', { views: 1, rooms: -1 }]];
    let refused = 0;
    for (const [d, w] of bad) if (await C.add(d, w) === false) refused++;
    check(G, refused === bad.length && eq(st.m.get('d:2026-12-16'), { views: 4, rooms: 1, joins: 2 }) && st.m.size === 2,
      `bad days and counts (zero, negative, fractions, text, over 1,000,000, unknown, a wrong date) are refused and change nothing (${refused} of ${bad.length})`);
    const z = Object.fromEntries(worker.BATTLE_KINDS.map(k => [k, 0])), zz = { started: z, finished: z };
    check(G, eq(await C.list(90), [{ day: '2026-12-17', views: 1, rooms: 0, joins: 0, ...zz }, { day: '2026-12-16', views: 4, rooms: 1, joins: 2, ...zz }])
      && eq(await C.list(1), [{ day: '2026-12-17', views: 1, rooms: 0, joins: 0, ...zz }]), 'list gives the newest days first, at most the number asked');
    // kept 400 days: a new day deletes the records older than that
    const st2 = fakeStorage(), C2 = new Counts({ storage: st2 }, {});
    const at = d => dayOf(Date.parse('2026-12-16T00:00:00Z') - d * 86400000);
    for (const d of [401, 400, 399, 1]) await st2.put('d:' + at(d), { views: 1, rooms: 0, joins: 0 });
    await C2.add('2026-12-16', { views: 1 });
    check(G, eq([...st2.m.keys()].sort(), ['d:' + at(400), 'd:' + at(399), 'd:' + at(1), 'd:2026-12-16'].sort()),
      'a new day deletes the days older than 400 (401 days gone, 400 and 399 kept)', [...st2.m.keys()]);
  }
  // ---- rooms: opened and friends joined ----
  {
    const told = [];
    const env = { COUNTS: { getByName: name => ({ add: async (d, w) => { told.push([name, d, w]); return true; } }) } };
    clock = makeClock();
    const ctx = makeCtx(), R = { ctx, room: new Room(ctx, env) };
    R.join = async (q = '') => { const res = await R.room.fetch({ url: 'https://fok.test/room/ABCD' + (q ? '?' + q : ''), headers: headers({ Upgrade: 'websocket' }) }); clock.advance(1); return player(R, res); };
    const day = dayOf(clock.now);
    const a = await R.join('peer=p0000000000a1&key=aaaaaaaaaaaaaaaa'); await settle();
    check(G, eq(told, [['all', day, { rooms: 1 }]]), 'the first page in an empty room counts a room opened, in the one Counts object, nothing about the page', told);
    const b = await R.join(), c = await R.join(); await settle();
    check(G, eq(told.slice(1), [['all', day, { joins: 1 }], ['all', day, { joins: 1 }]]), 'each page joining someone counts a friend joined', told);
    await a.close(1006);
    const a2 = await R.join('peer=p0000000000a1&key=aaaaaaaaaaaaaaaa'); await settle();
    check(G, told.length === 3 && a2.id() === 'p0000000000a1', 'a page taking its place back after a drop-out is not counted again', told.length);
    await a2.close(1000); await b.close(1000); await c.close(1000);
    clock.advance(86400000);
    await R.join(); await settle();
    check(G, eq(told.at(-1), ['all', dayOf(clock.now), { rooms: 1 }]) && told.length === 4, 'a room emptied and used again the next day counts as opened again, on that day', told.at(-1));
    // a dropped page's place kept: the next page joins someone, it does not open the room
    const ctx2 = makeCtx(), R2 = { ctx: ctx2, room: new Room(ctx2, env) };
    const j2 = async q => player(R2, await R2.room.fetch({ url: 'https://fok.test/room/WXYZ' + (q ? '?' + q : ''), headers: headers({ Upgrade: 'websocket' }) }));
    const x = await j2('peer=p0000000000b1&key=bbbbbbbbbbbbbbbb'); await x.close(1006);
    await j2(); await settle();
    check(G, eq(told.slice(-2).map(t => t[2]), [{ rooms: 1 }, { joins: 1 }]), 'a page arriving while a dropped page\'s place is kept counts as joining, not as a new room');
    // the counts failing never troubles the room
    const ctx3 = makeCtx(), R3 = new Room(ctx3, { COUNTS: { getByName: () => ({ add: async () => { throw new Error('Exceeded allowed volume of requests'); } }) } });
    const res = await R3.fetch({ url: 'https://fok.test/room/QQQQ', headers: headers({ Upgrade: 'websocket' }) }); await settle();
    check(G, res.status === 101 && res.webSocket.inbox.length === 1, 'a room still opens when the counts are unavailable');
    const ctx4 = makeCtx(), R4 = new Room(ctx4, {});
    check(G, (await R4.fetch({ url: 'https://fok.test/room/QQQQ', headers: headers({ Upgrade: 'websocket' }) })).status === 101, 'and when there are no counts at all (tests, wrangler without the binding)');
  }
  // ---- page views: one POST /v per page load (sent by wrapper/page.js), batched in the Worker for 10 s ----
  {
    clock = makeClock(Date.parse('2026-12-16T23:59:50Z'));
    viewsReset();
    const added = [], waited = [];
    const env = { COUNTS: { getByName: () => ({ add: async (d, w) => { added.push([d, w]); return true; }, list: async () => [] }) } };
    const ctx = { waitUntil: p => waited.push(p) };
    const go = (method = 'POST', e = env, url = 'https://fok.test/v') => worker.default.fetch({ url, method, headers: headers({}) }, e, ctx);
    const r = await go(); await settle();
    check(G, r.status === 204 && r.body === null, 'POST /v is answered 204 with no body', r.status);
    check(G, eq(added, [['2026-12-16', { views: 1 }]]) && waited.length === 1, 'the first view is sent on at once, kept alive with waitUntil', added);
    clock.advance(1000); await go(); await go(); await settle();
    check(G, added.length === 1 && waited.length === 2 && clock.timers.length === 1, 'more views within 10 s wait in the Worker under one timer (one waitUntil), not sent one by one', [added.length, waited.length]);
    clock.advance(8999); await settle();
    check(G, added.length === 1, 'not before the 10 s are up');
    clock.advance(1); await settle();   // 00:00:00, the timer fires on its own, no request needed
    check(G, eq(added.slice(1), [['2026-12-16', { views: 2 }]]) && clock.timers.length === 0, 'the timer sends them when the 10 s are up, with no later request', added);
    const w = waited[1]; let done = false; w.then(() => { done = true; }); await settle();
    check(G, done, 'the timer\'s waitUntil promise ends once they are sent');
    // the quiet case: four views within 10 s, then nothing at all
    viewsReset(); added.length = 0; waited.length = 0;
    clock.advance(10000);
    for (let i = 0; i < 4; i++) { await go(); clock.advance(2000); }
    await settle();
    check(G, added.length === 1 && eq(added[0], [dayOf(clock.now), { views: 1 }]), 'quiet case: the first of four views is sent at once', added);
    clock.advance(10000); await settle();
    const total = added.reduce((n, a) => n + a[1].views, 0);
    check(G, total === 4 && added.length === 2 && waited.length === 2, `quiet case: four views in 10 s and then no request at all: all four counted (${total}), in two sends`, added);
    check(G, clock.timers.length === 0, 'and no timer is left waiting');
    // views either side of midnight in one wait go under their own days
    viewsReset(); added.length = 0;
    clock = makeClock(Date.parse('2026-12-17T23:59:58Z')); viewsReset();
    await go(); clock.advance(1000); await go(); clock.advance(2000); await go(); clock.advance(10000); await settle();
    check(G, eq(added, [['2026-12-17', { views: 1 }], ['2026-12-17', { views: 1 }], ['2026-12-18', { views: 1 }]]), 'each view under its own UTC day', added);
    // anything but POST is not counted
    viewsReset(); added.length = 0; clock.advance(20000);
    for (const m of ['GET', 'HEAD', 'PUT', 'DELETE']) check(G, (await go(m)).status === 405, `${m} /v gets 405`);
    clock.advance(20000); await settle();
    check(G, added.length === 0 && clock.timers.length === 0, 'and nothing is counted for them', added);
    check(G, (await go('POST', env, 'https://fok.test/v/x')).status === 404 && (await go('POST', env, 'https://fok.test/')).status === 404,
      'only /v itself counts (/v/x and / are not the Worker\'s: the page is a static file)');
    clock.advance(20000); await settle();
    check(G, added.length === 0, 'nothing counted for those either');
    // counting never breaks the answer
    viewsReset(); clock.advance(20000);
    const failing = { COUNTS: { getByName: () => ({ add: async () => { throw new Error('Exceeded'); } }) } };
    const r2 = await go('POST', failing); await settle();
    check(G, r2.status === 204, 'Counts failing (its allowance used up): still 204');
    viewsReset(); clock.advance(20000);
    const throwing = { COUNTS: { getByName: () => { throw new Error('binding broken'); } } };
    let r3; try { r3 = await go('POST', throwing); } catch (e) { r3 = { status: 'threw ' + e.message }; }
    check(G, r3.status === 204, 'the Counts binding throwing: still 204', r3.status);
    let r3s; try { r3s = await worker.default.fetch({ url: 'https://fok.test/stats', method: 'GET', headers: headers({}) }, throwing, {}); } catch (e) { r3s = { status: 'threw' }; }
    check(G, r3s.status === 503, '/stats with the binding throwing: 503, no throw', r3s.status);
    viewsReset(); clock.advance(20000);
    const r4 = await go('POST', {}); await settle();
    check(G, r4.status === 204 && clock.timers.length === 0, 'no COUNTS binding: 204, nothing kept');
    viewsReset();
  }
  // ---- battles started and finished (issue 130): POST /b?<key> from the page that runs a battle ----
  {
    const { BATTLES, BATTLE_KINDS } = worker;
    const kinds = ['solo-classic', 'solo-team', 'solo-bots', 'solo-ffa', 'solo-challenge', 'solo-lesson', 'online-classic', 'online-team', 'online-bots', 'online-ffa'];
    check(G, eq(BATTLE_KINDS, kinds) && eq(BATTLES, [...kinds.map(k => 'started-' + k), ...kinds.map(k => 'finished-' + k)]),
      'the battle kinds are exactly solo or online by mode (classic, team, bots, ffa; solo also challenge and lesson), each started and finished: 20 keys', BATTLES);
    const listIn = f => { const m = /(?:var KINDS|export const BATTLE_KINDS) = (\[[^\]]*\]);/.exec(fs.readFileSync(path.join(SITE, f), 'utf8')); return m && JSON.parse(m[1].replace(/'/g, '"')); };
    check(G, eq(listIn('wrapper/page.js'), kinds) && eq(listIn('tests/serve.mjs'), kinds), 'the page and the test server know the same list');
    // the Counts object: battle totals beside the others, old days read as zero
    const st = fakeStorage(), C = new Counts({ storage: st }, {});
    await st.put('d:2026-12-18', { views: 7, rooms: 1, joins: 0 });   // a day kept before issue 130
    check(G, await C.add('2026-12-19', { views: 2, 'started-solo-classic': 3, 'finished-solo-classic': 2 }) && await C.add('2026-12-19', { 'started-online-team': 1 }),
      'battles started and finished are added to the day');
    check(G, eq(st.m.get('d:2026-12-19'), { views: 2, rooms: 0, joins: 0, 'started-solo-classic': 3, 'finished-solo-classic': 2, 'started-online-team': 1 }),
      'stored as totals in the day\'s one record, only the kinds counted', st.m.get('d:2026-12-19'));
    const bad = [{ 'started-solo-classic': 0 }, { 'finished-solo-ffa': -2 }, { 'started-solo-team': 0.5 }, { 'started-solo-team': '1' }, { 'started-solo-team': COUNTS.most + 1 },
      { 'started-online-lesson': 1 }, { 'started-online-challenge': 1 }, { 'ended-solo-classic': 1 }, { 'started-solo-classic': 1, 'finished-solo-classic': -1 }];
    let refused = 0;
    for (const w of bad) if (await C.add('2026-12-19', w) === false) refused++;
    check(G, refused === bad.length && eq(st.m.get('d:2026-12-19'), { views: 2, rooms: 0, joins: 0, 'started-solo-classic': 3, 'finished-solo-classic': 2, 'started-online-team': 1 }),
      `bad battle counts (zero, negative, fractions, text, too many, an online lesson or challenge, an unknown word) are refused and change nothing (${refused} of ${bad.length})`);
    const zero = Object.fromEntries(kinds.map(k => [k, 0]));
    const l = await C.list(2);
    check(G, eq(l, [
      { day: '2026-12-19', views: 2, rooms: 0, joins: 0, started: { ...zero, 'solo-classic': 3, 'online-team': 1 }, finished: { ...zero, 'solo-classic': 2 } },
      { day: '2026-12-18', views: 7, rooms: 1, joins: 0, started: zero, finished: zero }]),
    'list gives every kind started and finished, 0 where none was counted; a day from before issue 130 reads as zero', l);
    // the Worker: POST /b with one key and no body, 204, batched with the views
    clock = makeClock(Date.parse('2026-12-19T10:00:00Z'));
    viewsReset();
    const added = [], waited = [];
    const env = { COUNTS: { getByName: () => ({ add: async (d, w) => { added.push([d, w]); return true; } }) } };
    const ctx = { waitUntil: p => waited.push(p) };
    const go = (q, method = 'POST', h = {}, e = env) => worker.default.fetch({ url: 'https://fok.test/b' + q, method, headers: headers(h) }, e, ctx);
    const r = await go('?started-solo-classic'); await settle();
    check(G, r.status === 204 && r.body === null && r.headers['Cache-Control'] === 'no-store' && eq(added, [['2026-12-19', { 'started-solo-classic': 1 }]]),
      'POST /b?started-solo-classic: 204, no body, counted (the first at once)', added);
    clock.advance(1000);
    await go('?finished-solo-classic'); await go('?started-online-ffa'); await go('?started-online-ffa');
    await worker.default.fetch({ url: 'https://fok.test/v', method: 'POST', headers: headers({}) }, env, ctx);
    await settle();
    check(G, added.length === 1 && clock.timers.length === 1, 'later ones within 10 s wait with the page views under the one timer');
    clock.advance(9000); await settle();
    check(G, eq(added[1], ['2026-12-19', { 'finished-solo-classic': 1, 'started-online-ffa': 2, views: 1 }]) && added.length === 2,
      'and go to Counts together in one call when the 10 s are up', added[1]);
    // refused: anything but one key of the list, a body, another method; none counted
    viewsReset(); added.length = 0; clock.advance(20000);
    const refusedQ = ['', '?', '?started', '?started-solo-classic&finished-solo-classic', '?started-solo-classic,finished-solo-classic', '?k=started-solo-classic',
      '?started-online-lesson', '?STARTED-SOLO-CLASSIC', '?started-solo-classic%20', '?started-solo-classic&x=1', '?' + 'a'.repeat(5000)];
    let r400 = 0;
    for (const q of refusedQ) if ((await go(q)).status === 400) r400++;
    const withBody = await go('?started-solo-classic', 'POST', { 'Content-Length': '12' });
    const others = [];
    for (const m of ['GET', 'HEAD', 'PUT', 'DELETE']) others.push((await go('?started-solo-classic', m)).status);
    clock.advance(20000); await settle();
    check(G, r400 === refusedQ.length && withBody.status === 400 && others.every(s => s === 405) && added.length === 0 && clock.timers.length === 0,
      `refused and not counted: a missing, unknown, doubled or altered key (${r400} of ${refusedQ.length} got 400), a body (${withBody.status}), GET/HEAD/PUT/DELETE (${others.join(', ')})`, added);
    // failing quietly
    viewsReset(); clock.advance(20000);
    const failing = { COUNTS: { getByName: () => ({ add: async () => { throw new Error('Exceeded'); } }) } };
    const throwing = { COUNTS: { getByName: () => { throw new Error('binding broken'); } } };
    const f1 = await go('?started-solo-team', 'POST', {}, failing); await settle();
    viewsReset(); clock.advance(20000);
    let f2; try { f2 = await go('?started-solo-team', 'POST', {}, throwing); } catch (e) { f2 = { status: 'threw' }; }
    viewsReset(); clock.advance(20000);
    const f3 = await go('?started-solo-team', 'POST', {}, {}); await settle();
    check(G, f1.status === 204 && f2.status === 204 && f3.status === 204 && clock.timers.length === 0, 'Counts failing, the binding throwing, no binding: still 204, nothing kept', [f1.status, f2.status, f3.status]);
    viewsReset();
  }
  // ---- GET /stats ----
  {
    clock = makeClock(Date.parse('2026-12-16T12:00:00Z'));
    viewsReset();
    const zero = Object.fromEntries(worker.BATTLE_KINDS.map(k => [k, 0]));
    const days = Array.from({ length: 400 }, (_, i) => ({ day: dayOf(clock.now - i * 86400000), views: 400 - i, rooms: i % 3, joins: i % 5, started: { ...zero, 'solo-classic': i % 7 }, finished: { ...zero, 'solo-classic': i % 4 } }));
    let lists = 0, fail = false;
    const env = { COUNTS: { getByName: () => ({ list: async n => { lists++; if (fail) throw new Error('Exceeded'); return days.slice(0, n); } }) } };
    const get = (q = '', method = 'GET', e = env) => worker.default.fetch({ url: 'https://fok.test/stats' + q, method, headers: headers({}) }, e, {});
    const body = r => JSON.parse(r.body);
    let r = await get();
    const b = body(r);
    check(G, r.status === 200 && r.headers['Content-Type'].startsWith('application/json') && r.headers['Cache-Control'] === 'no-store',
      '/stats answers JSON, never stored by a cache', r.headers);
    check(G, b.days.length === 90 && eq(b.days[0], days[0]) && b.days.every(d => eq(Object.keys(d), ['day', 'views', 'rooms', 'joins', 'started', 'finished'])) && eq(Object.keys(b), ['about', 'days']),
      'the last 90 days by default, newest first, each only day, views, rooms, joins and battles started and finished by kind', b.days[0]);
    check(G, /battles started and finished/.test(b.about), '/stats says it counts battles too', b.about);
    check(G, body(await get('?days=1')).days.length === 1 && body(await get('?days=9999')).days.length === 400 && body(await get('?days=x')).days.length === 90 && body(await get('?days=0')).days.length === 90,
      '?days= picks 1 to 400 days; anything else gives 90');
    check(G, lists === 1, 'answers within 60 s come from the Worker\'s copy (one read of Counts for five answers)', lists);
    clock.advance(60000); await get();
    check(G, lists === 2, 'after 60 s Counts is read again', lists);
    check(G, (await get('', 'POST')).status === 405, 'only GET (others get 405)');
    viewsReset(); fail = true;
    check(G, (await get()).status === 503, 'Counts unavailable: 503');
    check(G, (await get('', 'GET', {})).status === 404, 'no Counts binding: 404');
  }
}

await relayTests();

// ---------- issue 29: the list of public games (Directory), the rooms that feed it and GET /lobbies ----------
async function directoryTests() {
  const G = 'list';
  const { Directory, DIR, nameOk, cleanName, lobbyEntry, forgetList } = worker;
  clock = makeClock();
  // one list on its own fake storage; D.stub is the binding the rooms and the Worker are given
  function newDir() {
    const store = new Map();
    const ctx = { storage: { get: async k => structuredClone(store.get(k)), put: async (k, v) => { store.set(k, structuredClone(v)); } } };
    const D = { ctx, store, obj: new Directory(ctx, {}), calls: 0 };
    const call = async (url, init = {}) => {
      D.calls++;
      const r = await D.obj.fetch({ url, method: init.method || 'GET', json: async () => JSON.parse(init.body) });
      return { status: r.status, text: async () => r.body, json: async () => JSON.parse(r.body) };
    };
    D.stub = { getByName: name => { D.name = name; return { fetch: call }; } };
    D.list = async () => (await call('https://directory/list')).json();
    D.put = async (room, ip, e) => (await call('https://directory/put', { method: 'POST', body: JSON.stringify({ room, ip, e }) })).status;
    D.rooms = async () => (await D.list()).games.map(g => g.room);
    return D;
  }
  const places = (...k) => k.concat(Array(8 - k.length).fill('x')).map((c, i) => [c, i % 2, ['macedon', 'persia', 'rome', 'india'][i % 4], 'major', 100, 0, c === 'h' ? 'Alex' : '']);
  const hostG = (o = {}) => ({ v: 2, code: 'QWER', role: 'host', kind: 'team', map: 'river', ru: { o: 1, c: 12, h: [100, 100], x: 1, f: 2 }, ph: 'lobby', pub: 1,
    bv: '0.1.0+abc1234', n: 1, open: 1, sl: places('h', 'o', 'a', 'o'), ...o });

  // the entry is read from the host's own lobby data, and only for a public lobby with an open place
  check(G, eq(lobbyEntry(hostG()), { nm: 'Alex', kind: 'team', map: 'river', n: 4, facs: ['macedon', 'rome'], free: 2, obj: 1, fl: 2, bv: '0.1.0+abc1234' }),
    'an entry: host name, mode, battlefield, armies, nations chosen, free places, objectives, flood, build', lobbyEntry(hostG()));
  check(G, [hostG({ pub: 0 }), hostG({ ph: 'muster' }), hostG({ ph: 'battle' }), hostG({ role: 'guest' }), hostG({ v: 1 }), hostG({ sl: places('h', 'p', 'a', 'a') }), hostG({ code: 'x' }), null, 'g']
    .every(g => lobbyEntry(g) === null), 'no entry when the switch is off, after the lobby, for a friend, with no open place, or for anything malformed');
  check(G, lobbyEntry(hostG({ kind: 'classic', map: '<b>', ru: null })).kind === 'team' && lobbyEntry(hostG({ map: '<b>' })).map === 'plain' && lobbyEntry(hostG({ ru: null })).obj === 0,
    'an unknown mode, battlefield or rules read as defaults');

  // the name filter
  check(G, ['Alex', 'Dickens', 'Hancock', 'Grapes', 'Cassius', 'Bassus', 'Spartacus'].every(nameOk), 'ordinary names pass (also those with a short word inside)');
  check(G, ['sh1t', 'FUCK', 'a$$', 'Dick', 'big dick', 'n1gga', 'Hitler88', 'b i t c h'].every(n => !nameOk(n)), 'filtered: stems anywhere, short words whole, digits read as letters');
  check(G, cleanName('sh1t') === 'A player' && cleanName('') === 'A player' && cleanName(42) === 'A player' && cleanName('<b>Bob</b>') === 'bBobb' && cleanName('A very long name indeed') === 'A very long name',
    'a listed name is cleaned as the game cleans it, and "A player" when it fails or is empty');

  // a room lists its own public lobby, follows its changes and unlists it
  {
    const D = newDir(), R = newRoom({ DIRECTORY: D.stub }, { id: 'ROOMA', ip: '1.2.3.4', keepClock: true });
    // a room tells the list at most once every DIR.gap: the trailing write is let out before each look at the list
    const all = [R];
    const settle = async () => { clock.advance(DIR.gap); for (const r of all) await r.room.told; };
    const h = await R.join('peer=p0123456789ab&key=0123456789abcdef'), f = await R.join();
    await f.patch({ g: { v: 2, code: 'QWER', role: 'guest', slot: 1 } });
    await settle();
    check(G, (await D.list()).games.length === 0, 'nothing is listed before the host switches Public game on');
    await h.patch({ g: hostG({ pub: 0 }) });
    await settle();
    check(G, (await D.list()).games.length === 0, 'a lobby with the switch off is not listed');
    await h.patch({ g: hostG() });
    let L = await D.list();
    check(G, L.games.length === 1 && L.games[0].room === 'ROOMA' && L.games[0].nm === 'Alex' && L.games[0].free === 2 && D.name === 'all', 'the switch on: the room lists its lobby on the one list ("all")', L);
    check(G, R.ctx.storage.alarm === clock.now + DIR.beat, 'and sets its heartbeat for 2 minutes later', R.ctx.storage.alarm - clock.now);
    const calls = D.calls;
    await h.patch({ snap: 'x' }); await h.patch({ g: hostG() });
    check(G, D.calls === calls, 'a write that does not change the entry costs the list nothing', D.calls - calls);
    await h.patch({ g: hostG({ sl: places('h', 'p', 'a', 'o') }) });
    await settle();
    check(G, (await D.list()).games[0].free === 1, 'a place taken: the entry says one free place');
    await h.patch({ g: hostG({ sl: places('h', 'p', 'a', 'p') }) });
    await settle();
    check(G, (await D.list()).games.length === 0, 'the last open place taken: unlisted');
    await h.patch({ g: hostG() });
    await settle();
    check(G, (await D.rooms()).includes('ROOMA'), 'a place open again: listed again');
    await h.patch({ g: hostG({ ph: 'muster' }) });
    await settle();
    check(G, (await D.list()).games.length === 0, 'the battle starts (muster): unlisted');
    await h.patch({ g: hostG() });
    await h.patch({ g: hostG({ pub: 0 }) });
    await settle();
    check(G, (await D.list()).games.length === 0, 'the switch off: unlisted');
    await h.patch({ g: hostG() });
    await h.patch({ g: null });
    await settle();
    check(G, (await D.list()).games.length === 0, 'the host leaves the lobby (its g cleared): unlisted');
    await h.patch({ g: hostG() });
    // only the room's owner (its first page) lists it: a friend's or a stranger's page claiming to be a public host changes nothing
    await h.patch({ g: hostG({ pub: 0 }) });
    await f.patch({ g: hostG({ sl: places('h', 'o', 'o', 'o').map(x => x[0] === 'h' ? [...x.slice(0, 6), 'Friend'] : x) }) });
    await settle();
    check(G, (await D.list()).games.length === 0, 'a friend\'s page sending a public host entry does not make a private lobby public');
    await h.patch({ g: hostG() });
    const s1 = await R.join();
    await s1.patch({ g: hostG({ code: 'FAKE', sl: places('h', 'o').map(x => x[0] === 'h' ? [...x.slice(0, 6), 'Faker'] : x) }) });
    await settle();
    let Ls = await D.list();
    check(G, Ls.games.length === 1 && Ls.games[0].nm === 'Alex' && Ls.games[0].free === 2 && Ls.games[0].n === 4, 'a stranger\'s fake host entry does not overwrite the real listing', Ls);
    await s1.patch({ g: null }); await s1.close(1000); await f.close(1006);
    await settle();
    Ls = await D.list();
    check(G, Ls.games.length === 1 && Ls.games[0].nm === 'Alex', 'and when the stranger and a friend leave, the real listing stays', Ls);
    const f2 = await R.join();
    await h.close(1000);
    check(G, (await D.list()).games.length === 0, 'the host\'s page leaves: unlisted at once');
    const h4 = await R.join('peer=p0123456789ad&key=0123456789abcdef');
    await h4.patch({ g: hostG() });
    await settle();
    check(G, (await D.list()).games.length === 0, 'a page joining a room whose owner has left (others still in it) cannot list it');
    await f2.close(1000); await h4.close(1000);
    // a room whose owner's line drops, then comes back with its id and key
    const R4 = newRoom({ DIRECTORY: D.stub }, { id: 'ROOMC', ip: '1.2.3.5', keepClock: true });
    all.push(R4);
    const h2 = await R4.join('peer=p0123456789ac&key=0123456789abcdef');
    await h2.patch({ g: hostG() });
    await settle();
    check(G, (await D.rooms()).includes('ROOMC'), 'the owner of another room lists it');
    await h2.close(1006);
    check(G, (await D.list()).games.length === 0, 'also when its line drops (the place kept 10 s is not listed)');
    const h3 = await R4.join('peer=p0123456789ac&key=0123456789abcdef');
    await h3.send(JSON.stringify({ t: 'p', patch: { g: hostG() }, all: true }));
    await settle();
    check(G, (await D.list()).games.length === 1, 'the owner back with its id and key, sending its whole presence, is listed again');
    // heartbeat and expiry
    clock.advance(DIR.beat - 1000); await R4.room.alarm(); clock.advance(DIR.beat - 1000);
    check(G, (await D.list()).games.length === 1 && R4.ctx.storage.alarm > clock.now, 'the heartbeat every 2 minutes keeps a live lobby listed past 3 minutes');
    clock.advance(DIR.ttl);
    check(G, (await D.list()).games.length === 0, 'an entry not heard of for 3 minutes expires (a crashed room)');
    R4.ctx.storage.alarm = null; await h3.patch({ g: hostG({ pub: 0 }) }); await R4.room.alarm();
    check(G, R4.ctx.storage.alarm === null, 'nothing listed: the alarm is not set again');
    // the list unreachable: the room goes on
    const R2 = newRoom({ DIRECTORY: { getByName: () => ({ fetch: async () => { throw new Error('down'); } }) } }, { id: 'ROOMB', keepClock: true });
    const a = await R2.join(), b = await R2.join();
    await a.patch({ g: hostG() });
    check(G, b.take().some(m => m.t === 'p' && m.patch.g && m.patch.g.pub === 1), 'with the list unreachable the presence still reaches the room');
    const R3 = newRoom({}, { keepClock: true }), c = await R3.join();
    await c.patch({ g: hostG() });
    check(G, R3.ctx.storage.alarm === null, 'a room without the list binding lists nothing');
  }

  // a host flicking the switch costs the list at most one request every DIR.gap (5 s), and nothing after a 409 until the next day
  {
    const D = newDir(), R = newRoom({ DIRECTORY: D.stub }, { id: 'ROOMT', ip: '4.4.4.4', keepClock: true });
    const settle = async () => { clock.advance(DIR.gap); await R.room.told; };
    const h = await R.join('peer=p0123456789ae&key=0123456789abcdef'), f = await R.join();
    // 591 changes at 29 a second (under the room's 30 a second) for 20 s, the switch on and off, then a place taken
    const n0 = D.calls, t0 = clock.now;
    let sent = 0;
    for (let i = 0; i < 590; i++) { await h.patch({ g: hostG({ pub: i % 2 ? 0 : 1 }) }); sent++; clock.advance(34); }
    await h.patch({ g: hostG({ sl: places('h', 'p', 'a', 'o') }) }); sent++;
    const span = clock.now - t0, during = D.calls - n0;
    await settle();
    const calls = D.calls - n0;
    check(G, !h.server.closed && sent === 591 && span >= 20000, 'a host sends 591 lobby changes in 20 s without being closed', [sent, span, h.server.closed]);
    check(G, during === 5 && calls === 6, 'they cost the list 6 requests (one at once, then at most one every 5 s, and the trailing one), not 591', [during, calls]);
    check(G, calls <= Math.ceil(span / DIR.gap) + 2, 'at most one request per 5 s plus the first and the last', calls);
    let L = await D.list();
    check(G, L.games.length === 1 && L.games[0].room === 'ROOMT' && L.games[0].free === 1, 'after the trailing write the list holds the newest state (one free place)', L);
    await h.patch({ g: hostG({ pub: 0 }) }); await settle();
    check(G, (await D.list()).games.length === 0, 'switched off within 5 s of the last request: unlisted by the trailing write');
    await h.patch({ g: hostG() }); await h.patch({ g: hostG({ pub: 0 }) }); await h.patch({ g: hostG() }); await h.patch({ g: hostG({ pub: 0 }) });
    const c1 = D.calls; await settle();
    check(G, D.calls - c1 <= 1 && (await D.list()).games.length === 0, 'on and off again within the gap: the list is told at most once and stays right', D.calls - c1);
    await h.patch({ g: hostG() }); await settle();
    const c2 = D.calls;
    await h.patch({ g: hostG({ sl: places('h', 'p', 'a', 'o') }) });   // 5 s after the last request: told at once
    await h.patch({ g: hostG() });                                     // within the gap: waits
    await h.close(1000);
    // three requests: the change told at once, the unlisting, and this look at the list
    check(G, (await D.list()).games.length === 0 && D.calls - c2 === 3, 'the host leaving within the gap: the waiting write is dropped and the room unlisted at once', D.calls - c2);
    clock.advance(DIR.gap * 2);
    check(G, D.calls - c2 === 3, 'and nothing more is sent later', D.calls - c2);
    // the list resting (409): the room asks nothing more today, its heartbeat included, and again the next UTC day
    const R2 = newRoom({ DIRECTORY: D.stub }, { id: 'ROOMU', ip: '4.4.4.5', keepClock: true });
    const settle2 = async () => { clock.advance(DIR.gap); await R2.room.told; };
    const g = await R2.join('peer=p0123456789af&key=0123456789abcdef');
    const st = await D.obj.state();
    st.day = new Date(clock.now).toISOString().slice(0, 10); st.n = DIR.day;
    const r0 = D.calls;
    await g.patch({ g: hostG() });
    check(G, D.calls - r0 === 1 && st.n === DIR.day + 1, 'the room\'s request is refused (409, the list resting)', D.calls - r0);
    for (let i = 0; i < 40; i++) { await g.patch({ g: hostG({ pub: i % 2 }) }); await settle2(); }
    await g.patch({ g: hostG() }); await R2.room.alarm(); await settle2();
    check(G, D.calls - r0 === 1, 'after the 409: 41 changes over 200 s and the heartbeat cost the list nothing', D.calls - r0);
    const midnight = Math.ceil((clock.now + 1) / 86400000) * 86400000;
    clock.advance(midnight - clock.now + 1);
    await g.patch({ g: hostG({ sl: places('h', 'p', 'a', 'o') }) }); await settle2();
    L = await D.list();
    check(G, D.calls - r0 === 3 && L.games.length === 1 && L.games[0].room === 'ROOMU' && L.games[0].free === 1, 'the next UTC day the room lists again', [D.calls - r0, L]);
    await g.close(1000);
    check(G, (await D.list()).games.length === 0, 'and unlists when its host leaves');
  }

  // the limits
  {
    const D = newDir(), e = lobbyEntry(hostG());
    check(G, await D.put('ROOM1', '9.9.9.9', e) === 200 && await D.put('ROOM2', '9.9.9.9', e) === 200 && await D.put('ROOM3', '9.9.9.9', e) === 429,
      'at most 2 public lobbies per internet address (the third refused, 429)');
    check(G, await D.put('ROOM1', '9.9.9.9', e) === 200 && await D.put('ROOM4', '8.8.8.8', e) === 200, 'a listed room renews, and another address lists');
    check(G, eq(await D.rooms(), ['ROOM4', 'ROOM2', 'ROOM1']), 'newest first, and a renewal keeps its place', await D.rooms());
    const R = newRoom({ DIRECTORY: D.stub }, { id: 'ROOM5', ip: '9.9.9.9', keepClock: true }), h = await R.join();
    await h.patch({ g: hostG() });
    check(G, !(await D.rooms()).includes('ROOM5'), 'a third room from one address is not listed through the room either');
    for (let i = 0; i < DIR.keep + 2; i++) { clock.advance(1); await D.put('M' + String(i).padStart(3, '0'), '10.0.0.' + i, e); }
    const rooms = await D.rooms();
    check(G, rooms.length === DIR.keep && rooms[0] === 'M031' && !rooms.includes('ROOM1') && rooms.includes('M002'), 'at most 30 entries kept: the oldest go, the newest first', [rooms.length, rooms[0]]);
    check(G, await D.put('bad room', '', e) === 400 && await D.put('ROOM6', '', null) === 400 && (await D.stub.getByName().fetch('https://directory/what')).status === 404 &&
      (await D.stub.getByName().fetch('https://directory/del', { method: 'POST', body: 'not json' })).status === 400, 'malformed requests are refused');
    check(G, (await D.stub.getByName().fetch('https://directory/del', { method: 'POST', body: JSON.stringify({ room: 'NONE' }) })).status === 200, 'removing a room not listed is fine');
    await D.put('ROOM7', '7.7.7.7', { ...e, nm: 'sh1t', facs: ['rome', '<x>'], n: 99, free: -3, fl: 9, kind: 'x', map: 'X', bv: 5 });
    const g7 = (await D.list()).games.find(g => g.room === 'ROOM7');
    check(G, g7 && g7.nm === 'A player' && eq(g7.facs, ['rome']) && g7.n === 8 && g7.free === 0 && g7.fl === 3 && g7.kind === 'team' && g7.map === 'plain' && g7.bv === '',
      'the list cleans every field itself; a filtered name is listed as "A player"', g7);
    // a restart forgets nothing
    D.obj = new Directory(D.ctx, {});
    check(G, (await D.rooms()).length === DIR.keep, 'a restarted list reads its entries back from storage');
    // the daily cap
    const s = await D.obj.state();
    s.n = DIR.day - 1;
    let L = await D.list();
    check(G, !L.rest && L.games.length === DIR.keep, 'the last request under the daily cap still lists');
    L = await D.list();
    check(G, L.rest === true && L.games.length === 0, 'past the cap (20% of the free plan\'s requests): the list rests', L);
    check(G, await D.put('ROOM8', '6.6.6.6', e) === 409, 'and lists nothing more');
    check(G, D.store.get('s').n >= DIR.day, 'the count is saved when the cap is reached', D.store.get('s').n);
    const midnight = Math.ceil((clock.now + 1) / 86400000) * 86400000;
    clock.advance(midnight - clock.now + 1);
    L = await D.list();
    check(G, L.rest === false, 'the next day (UTC) the list is back');
  }

  // GET /lobbies in the Worker: kept 10 s in memory
  {
    const D = newDir(), env = { DIRECTORY: D.stub, ROOMS: {} };
    await D.put('ROOMZ', '5.5.5.5', lobbyEntry(hostG()));
    forgetList();
    const get = (method = 'GET') => worker.default.fetch({ url: 'https://fok.test/lobbies', method, headers: headers({}) }, env);
    const n0 = D.calls;
    let r = await get();
    const body = JSON.parse(r.body);
    check(G, r.status === 200 && body.games.length === 1 && body.games[0].room === 'ROOMZ' && !('ip' in body.games[0]), 'GET /lobbies lists the games (no address shown)', body);
    await get(); clock.advance(DIR.cache - 1); await get();
    check(G, D.calls - n0 === 1, 'three reads within 10 s cost the list one request', D.calls - n0);
    clock.advance(1); await get();
    check(G, D.calls - n0 === 2, 'after 10 s it asks again', D.calls - n0);
    check(G, (await get('POST')).status === 405, 'only GET');
    forgetList();
    r = await worker.default.fetch({ url: 'https://fok.test/lobbies', method: 'GET', headers: headers({}) }, { DIRECTORY: { getByName: () => ({ fetch: async () => { throw new Error('Exceeded allowed volume'); } }) } });
    check(G, JSON.parse(r.body).rest === true, 'the list unreachable (the daily allowance): the page is told the list rests');
    forgetList();
    r = await worker.default.fetch({ url: 'https://fok.test/lobbies', method: 'GET', headers: headers({}) }, {});
    check(G, r.status === 404, 'without the list binding /lobbies is not there');
  }
}
await directoryTests();
Object.assign(globalThis, { Response: saved.Response, WebSocketPair: saved.WebSocketPair, WebSocketRequestResponsePair: saved.Pair,
  setTimeout: saved.setTimeout, clearTimeout: saved.clearTimeout });
Date.now = saved.now;
for (const k of ['WebSocketPair', 'WebSocketRequestResponsePair']) if (globalThis[k] === undefined) delete globalThis[k];

// =====================================================================================================================
// The stand-in
// =====================================================================================================================
const SHIM = fs.readFileSync(path.join(SITE, 'room-shim.js'), 'utf8');
const ALPHA = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;

// One page running the stand-in. Returns { room, win, sockets, clock, rafs, frame() }. The fake WebSocket is driven by
// the test: s.open(), s.recv(message), s.drop(code); the page's own close() reaches onclose on the next timer turn.
function page({ hash = '', host = 'fok.test', protocol = 'https:', search = '', hidden = false, raf = true } = {}) {
  const ck = makeClock(1000);
  const sockets = [], rafs = [];
  class WS {
    constructor(url) { this.url = url; this.readyState = 0; this.sent = []; this.bufferedAmount = 0; this.closedWith = null; sockets.push(this); }
    send(m) { if (this.readyState !== 1) throw new Error('not open'); this.sent.push(m); }
    close(code = 1000, reason = '') { if (this.readyState === 3) return; this.readyState = 3; this.closedWith = code; ck.setTimeout(() => this.onclose && this.onclose({ code, reason }), 0); }
    open() { this.readyState = 1; this.onopen(); }
    recv(m) { this.onmessage({ data: typeof m === 'string' ? m : JSON.stringify(m) }); }
    drop(code = 1006) { this.readyState = 3; this.onclose({ code, reason: '' }); }
    json() { return this.sent.filter(m => m[0] === '{').map(m => JSON.parse(m)); }
  }
  const hostname = host.replace(/:\d+$/, '');
  const win = {
    location: { origin: protocol + '//' + host, pathname: '/', hash: hash ? '#' + hash : '', protocol, host, hostname, search },
    __stats: { rtt: null },
    requestAnimationFrame: raf ? cb => rafs.push(cb) : undefined,
  };
  const history = { state: null, replaceState(s, t, u) { win.location.hash = u; } };
  const performance = { now: () => ck.now };
  const document = { hidden };
  class MessageChannel { constructor() { this.port1 = {}; this.port2 = { postMessage: () => queueMicrotask(() => this.port1.onmessage()) }; } }
  // eslint-disable-next-line no-new-func
  new Function('window', 'history', 'WebSocket', 'performance', 'crypto', 'TextEncoder', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
    'URLSearchParams', 'document', 'MessageChannel', 'requestAnimationFrame', SHIM + '\n//# sourceURL=site/room-shim.js')(
    win, history, WS, performance, crypto, TextEncoder, ck.setTimeout, ck.clearTimeout, ck.setInterval, ck.clearInterval,
    URLSearchParams, document, MessageChannel, win.requestAnimationFrame);
  let room = null;
  win.claude.use('room').then(r => { room = r; });
  const P = { win, sockets, clock: ck, rafs, get room() { return room; } };
  P.frame = () => { const cbs = rafs.splice(0); for (const cb of cbs) cb(); };
  P.ws = () => sockets.at(-1);
  P.me = () => new URL(P.ws().url).searchParams.get('peer');
  return P;
}
const tick = () => new Promise(r => queueMicrotask(r));

async function shimTests() {
  const G = 'stand-in';
  // ---- room id, connecting ----
  {
    const p = page();
    await tick();
    const room = p.room;
    check(G, room.roomId === null && room.link === 'https://fok.test/' && p.sockets.length === 0, 'a page without a room id does not connect');
    check(G, (await p.win.claude.use('other')) === null, 'only the room is offered');
    await room.presence({});
    check(G, room.roomId === null && p.sockets.length === 0, 'an empty presence write neither makes a room nor connects');
    await room.presence({ g: { role: 'host' } });
    const id = room.roomId;
    check(G, ALPHA.test(id), 'the first presence write makes a room id of six of A-Z2-9 without look-alikes', id);
    check(G, p.win.location.hash === '#' + id && room.link === 'https://fok.test/#' + id, 'the id goes into the address bar and the invite link', room.link);
    check(G, p.sockets.length === 1 && new RegExp(`^wss://fok\\.test/room/${id}\\?peer=p[0-9a-f]{12}&key=[0-9a-f]{16}&ack=1$`).test(p.ws().url),
      'and the page connects (wss, its own peer id and secret key, ack=1)', p.ws().url);
    const ids = new Set();
    for (let i = 0; i < 300; i++) { const q = page(); await tick(); await q.room.presence({ a: 1 }); ids.add(q.room.roomId); }
    check(G, [...ids].every(x => ALPHA.test(x)) && ids.size > 290, '300 new rooms: every id well formed, nearly all different', ids.size);
    const h = page({ hash: 'k7qd2m', protocol: 'http:', host: 'localhost:8787' });
    await tick();
    check(G, h.room.roomId === 'K7QD2M' && h.sockets.length === 1 && h.ws().url.startsWith('ws://localhost:8787/room/K7QD2M?'), 'a page opened with an id connects at once (ws on http), id in capitals', h.ws().url);
    const bad = page({ hash: 'a!' });
    await tick();
    check(G, bad.room.roomId === null && bad.sockets.length === 0, 'a malformed id in the address is ignored');
  }
  // ---- writes before and after open, undefined as null, the limit ----
  {
    const p = page({ hash: 'ROOM22' });
    await tick();
    const room = p.room, ws = p.ws();
    await room.presence({ a: 1 });
    await room.presence({ b: 2 });
    check(G, ws.sent.length === 0, 'nothing is sent before the connection opens');
    ws.open();
    check(G, eq(ws.json(), [{ t: 'p', patch: { a: 1, b: 2 }, all: true }]), 'on open the whole presence is sent once, with all', ws.json());
    await room.presence({ c: 3 });
    await room.presence({ c: 3 });
    check(G, eq(ws.json().slice(1), [{ t: 'p', patch: { c: 3 } }]), 'a change is sent as a patch, an unchanged write not at all', ws.json());
    await room.presence({ a: undefined, b: null });
    check(G, eq(ws.json().at(-1), { t: 'p', patch: { a: null, b: null } }), '`undefined` in a patch travels as `null`', ws.json().at(-1));
    check(G, eq(room.peers().at(-1).presence, { c: 3 }), 'and clears the key in the page\'s own presence', room.peers().at(-1));
    let err = null;
    await room.presence({ big: 'é'.repeat(2100) }).catch(e => { err = e; });
    check(G, err && /4096/.test(err.message) && eq(room.peers().at(-1).presence, { c: 3 }) && ws.json().length === 3, 'a presence over 4,096 bytes is refused and not sent', err && err.message);
    // receipts every 8 KB read
    ws.recv({ t: 'p', peer: 'pbbbbbbbbbbbb', patch: { r: 'x'.repeat(9000) } });
    check(G, /^a9\d{3}$/.test(ws.sent.at(-1)), 'after 8 KB read the page sends a receipt (a + count)', ws.sent.at(-1));
    // backlog
    ws.bufferedAmount = 5000;
    check(G, room.backlog === 5000, 'room.backlog is what the socket has not sent yet', room.backlog);
  }
  // ---- peers(): same object while unchanged; changes once a frame ----
  {
    const p = page({ hash: 'ROOM33' });
    await tick();
    const room = p.room, ws = p.ws();
    let calls = 0, last = null;
    room.onPeers(e => { calls++; last = e; });
    ws.open();
    const me = p.me();
    ws.recv({ t: 'hello', you: me, peers: [{ peer: 'pbbbbbbbbbbbb', presence: { x: 1 } }, { peer: 'pcccccccccccc', presence: {} }, { peer: me, presence: {} }] });
    ws.recv({ t: 'join', peer: 'pdddddddddddd' });
    ws.recv({ t: 'p', peer: 'pcccccccccccc', patch: { y: 1 } });
    check(G, calls === 0, 'changes are not passed on before the frame');
    p.frame();
    check(G, calls === 1 && eq(last.peers.map(x => [x.peer, x.sameTab, x.presence]), [['pbbbbbbbbbbbb', false, { x: 1 }], ['pcccccccccccc', false, { y: 1 }], ['pdddddddddddd', false, {}], [me, true, {}]]),
      'three messages make one call at the next frame, with every peer and this page last (sameTab)', last && last.peers);
    p.clock.advance(150);
    check(G, calls === 1, 'the timer fallback does not call a second time');
    const l1 = room.peers(), l2 = room.peers();
    check(G, l1.every((e, i) => e === l2[i]), 'a peer whose presence has not changed comes back as the same object');
    ws.recv({ t: 'p', peer: 'pbbbbbbbbbbbb', patch: { x: null, z: 2 } });
    const l3 = room.peers();
    check(G, l3[0] !== l1[0] && eq(l3[0].presence, { z: 2 }) && l3[1] === l1[1] && l3[3] === l1[3], 'a changed peer is a new object (null cleared its key), the others stay the same', l3[0]);
    await room.presence({ me: 1 });
    check(G, room.peers().at(-1) !== l1[3] && room.peers()[1] === l1[1], 'the page\'s own entry is new after its own write');
    ws.recv({ t: 's', peer: 'pcccccccccccc', presence: { whole: 1 } });
    ws.recv({ t: 'leave', peer: 'pdddddddddddd' });
    ws.recv({ t: 'unknown' });
    ws.recv('not json');
    p.frame();
    check(G, eq(room.peers().map(x => x.peer), ['pbbbbbbbbbbbb', 'pcccccccccccc', me]) && eq(room.peers()[1].presence, { whole: 1 }), 'a whole presence {t:\'s\'} replaces, a leave removes the peer');
    ws.recv({ t: 'hello', you: 'p999999999999', peers: [{ peer: 'p999999999999', presence: {} }] });
    check(G, room.peers().at(-1).peer === 'p999999999999', 'the relay may give the page another id (a taken one): the page takes it');
    // no animation frames: the 100 ms timer; a hidden tab: a message to itself, at once
    const q = page({ hash: 'ROOM44', raf: false });
    await tick();
    let qc = 0;
    q.room.onPeers(() => qc++);
    q.ws().open();
    q.ws().recv({ t: 'join', peer: 'pbbbbbbbbbbbb' });
    q.clock.advance(99);
    const before = qc;
    q.clock.advance(1);
    check(G, before === 0 && qc === 1, 'without animation frames the change comes after 100 ms');
    const hid = page({ hash: 'ROOM55', hidden: true });
    await tick();
    let hc = 0;
    hid.room.onPeers(() => hc++);
    hid.ws().open();
    hid.ws().recv({ t: 'join', peer: 'pbbbbbbbbbbbb' });
    hid.ws().recv({ t: 'join', peer: 'pcccccccccccc' });
    await tick(); await tick();
    check(G, hc === 1 && hid.rafs.length === 0, 'in a hidden tab the change comes at once, without a frame, once', hc);
  }
  // ---- the 15 s silence at its edge (the page checks every 5 s from open) ----
  for (const [heard, closes] of [[1, false], [4999, true]]) {
    const p = page({ hash: 'ROOMBB' });
    await tick();
    const ws = p.ws(), t0 = p.clock.now;
    ws.open();
    p.clock.advance(heard);
    ws.recv({ t: 'join', peer: 'pbbbbbbbbbbbb' });   // last word heard at t0 + heard
    p.clock.advance(t0 + (closes ? 20000 : 15000) - p.clock.now);   // the check at 14,999 or 15,001 ms after it
    check(G, closes ? ws.closedWith === 4901 : ws.closedWith === null,
      `a connection silent ${closes ? '15,001 ms is closed with 4901' : '14,999 ms stays open'}`, ws.closedWith);
  }
  // ---- the receipt at exactly 8 KB read ----
  {
    const p = page({ hash: 'ROOMCC' });
    await tick();
    const ws = p.ws();
    ws.open();
    const m1 = JSON.stringify({ t: 'p', peer: 'pbbbbbbbbbbbb', patch: { r: 'x'.repeat(8060) } });
    ws.recv(m1);
    const none = !ws.sent.some(m => /^a\d/.test(m));
    const m2 = JSON.stringify({ t: 'p', peer: 'pbbbbbbbbbbbb', patch: { r: 'y'.repeat(60) } });
    ws.recv(m2);
    const receipts = ws.sent.filter(m => /^a\d/.test(m));
    check(G, m1.length < 8192 && m1.length + m2.length >= 8192 && none && eq(receipts, ['a' + (m1.length + m2.length)]),
      `no receipt after ${m1.length.toLocaleString('en')} characters read; one with the exact count (a${m1.length + m2.length}) once 8,192 is passed`, receipts);
  }
  // ---- round trip ----
  {
    const p = page({ hash: 'ROOM66' });
    await tick();
    const ws = p.ws();
    ws.open();
    p.clock.advance(5000);
    check(G, ws.sent.at(-1) === 'ping', 'the page pings every 5 s');
    p.clock.advance(31);
    ws.recv('pong');
    check(G, p.win.__stats.rtt === 31, 'the answer gives __stats.rtt in ms', p.win.__stats.rtt);
  }
  // ---- drop-outs: reconnect for 10 s, then onClose ----
  {
    const p = page({ hash: 'ROOM77' });
    await tick();
    const room = p.room;
    let why = 'not yet', changes = 0;
    room.onPeers(() => changes++, w => { why = w; });
    const s1 = p.ws();
    s1.open();
    await room.presence({ army: 1 });
    const me = p.me(), key = new URL(s1.url).searchParams.get('key');
    s1.recv({ t: 'hello', you: me, peers: [{ peer: 'pbbbbbbbbbbbb', presence: { b: 1 } }, { peer: me, presence: {} }] });
    s1.drop(1006);
    p.clock.advance(299);
    check(G, p.sockets.length === 1, 'after a drop the page waits a moment');
    p.clock.advance(1);
    const s2 = p.ws();
    check(G, p.sockets.length === 2 && new URL(s2.url).searchParams.get('peer') === me && new URL(s2.url).searchParams.get('key') === key,
      'then connects again with the same peer id and key', s2.url);
    s2.open();
    check(G, eq(s2.json()[0], { t: 'p', patch: { army: 1 }, all: true }), 'and sends its whole presence again', s2.json());
    // the friend is missing from the new hello: kept 10 s, as it may be reconnecting too
    s2.recv({ t: 'hello', you: me, peers: [{ peer: me, presence: { army: 1 } }] });
    p.frame();
    check(G, room.peers().some(x => x.peer === 'pbbbbbbbbbbbb'), 'a peer missing from the new hello is kept for now');
    s2.recv({ t: 'ping-ish' });
    p.clock.advance(9000);
    s2.recv('pong');
    check(G, room.peers().some(x => x.peer === 'pbbbbbbbbbbbb'), 'still kept after 9 s');
    p.clock.advance(2000);
    p.frame();
    check(G, !room.peers().some(x => x.peer === 'pbbbbbbbbbbbb') && why === 'not yet', 'and let go after 10 s; the game was never told of the drop');
    // a line that goes silent: closed after 15 s, then tried again
    p.clock.advance(15000);
    p.clock.advance(5000);
    check(G, s2.closedWith === 4901, 'a connection silent for 15 s is closed by the page (4901)', s2.closedWith);
    // no answer for 10 s from the last word heard: onClose()
    for (let i = 0; i < 30 && why === 'not yet'; i++) { p.clock.advance(500); const s = p.ws(); if (s.readyState === 0) s.drop(1006); }
    check(G, why === undefined, 'with no connection for 10 s the game hears onClose() with no reason', why);
    let err = null;
    await room.presence({ x: 1 }).catch(e => { err = e; });
    check(G, err && room.peers().length === 1, 'after giving up a presence write is refused and the peers are cleared');
    // a try that never opens is ended after 4 s
    const q = page({ hash: 'ROOM88' });
    await tick();
    q.room.onPeers(() => {}, () => {});
    q.clock.advance(4000);
    check(G, q.sockets[0].closedWith === 1000, 'a connection that neither opens nor fails is ended after 4 s');
    // refusals: 'full', 'today', and no retry
    for (const [code, want] of [[4001, 'full'], [4002, 'today'], [4003, undefined], [1009, undefined], [4000, undefined]]) {
      const r = page({ hash: 'ROOM99' });
      await tick();
      let w = 'not yet';
      r.room.onPeers(() => {}, x => { w = x; });
      r.ws().open();
      r.ws().drop(code);
      r.clock.advance(20000);
      check(G, w === want && r.sockets.length === 1, `closed with ${code}: onClose(${want === undefined ? '' : `'${want}'`}) at once, no retry`, { w, n: r.sockets.length });
    }
  }
  // ---- the test lane (TT3, localhost with ?net=): only to cover its settings; the normal build cuts it ----
  {
    const p = page({ hash: 'ROOMAA', protocol: 'http:', host: '127.0.0.1:8787', search: '?net=delay:20,jitter:0,stall:1/10,kbs:50' });
    await tick();
    const net = p.win.__net, ws = p.ws();
    check(G, net && net.delay === 20 && net.stallN === 1 && net.stallM === 10 && net.kbs === 50, 'TT3 reads ?net= on localhost', net);
    ws.open();
    await p.room.presence({ a: 'x'.repeat(1000) });
    check(G, ws.sent.length === 0 && p.room.backlog > 1000, 'TT3 holds what the page sends in its lane (counted in backlog)', p.room.backlog);
    p.clock.advance(1100);
    check(G, ws.sent.length >= 2 && p.room.backlog === 0, 'and sends it after the delay and the stall', ws.sent.length);
    let n = 0;
    p.room.onPeers(() => n++);
    ws.recv({ t: 'join', peer: 'pbbbbbbbbbbbb' });
    p.clock.advance(30); p.frame();
    check(G, n === 1, 'and delivers what it receives after the delay');
    net.stall(500);
    net.drop(1000);
    p.clock.advance(1);
    check(G, ws.closedWith === 4900, 'TT3 drop closes the connection (4900)');
    p.clock.advance(900);
    const before = p.sockets.length;
    p.clock.advance(200);
    check(G, before === 1 && p.sockets.length === 2, 'and the page waits the dropped time before connecting again', [before, p.sockets.length]);
  }
}

await shimTests();

const secs = ((Date.now() - T0) / 1000).toFixed(1);
console.log(failed ? `${failed} of ${passed + failed} checks failed (${secs} s)` : `all ${passed} relay and stand-in unit checks passed (${secs} s)`);
process.exit(failed ? 1 : 0);
