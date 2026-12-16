// Field of Kings: the website's Worker (step 2.1). Static files come from dist/ (Cloudflare serves them before this code
// runs); this code answers only what is not a file: /room/<id>, a WebSocket to the room of that id.
//
// The room is the website's stand-in for the artifact host's live room (presence only), so the game's network code runs
// unchanged. Each Durable Object `Room` is one room; one object per room id. What it does:
//   - on connect: gives the page a peer id (the one it asked for with ?peer=, when well formed and free) and sends everyone's current presence (`hello`), and tells the others (`join`);
//   - a message `{t:'p', patch}` is a presence patch: merged into that peer's presence by top-level key, `null` clears a
//     key, then passed on to the others as `{t:'p', peer, patch}`;
//   - on close: tells the others the peer left (`leave`);
//   - the text "ping" is answered "pong" by Cloudflare itself without waking the room (round-trip time for __stats).
// Nothing is written to storage. Each peer's presence is kept on its own connection (serializeAttachment, up to
// 16,384 bytes; a presence may be 4,096), so a room that hibernates while idle (the WebSocket Hibernation API: idle rooms
// are not billed) wakes up knowing everyone's presence. An empty room keeps nothing and is evicted by Cloudflare.
// Flow (step 3.5): a page that connects with ?ack=1 says every 8 KB or so how much it has read ("a" and the count). While
// more than 32 KB sent to it is unread, nothing more is sent to it: the senders whose presence changed meanwhile are
// noted (on its connection, so a hibernating room keeps the note) and, once it has read enough, each one's whole current
// presence goes to it at once as `{t:'s', peer, presence}`. A slow page so gets the newest snapshot, never a queue of
// old ones, and the others notice nothing. Presence is state, not a stream of events, so nothing that matters is lost.
// Drop-outs (step 3.7): a page names its peer id and a secret key (?peer=&key=). A connection that ends abnormally (not
// a normal close or the page going away), or brings nothing for 15 s (pages ping every 5 s), keeps its place and presence
// for 10 s before the others are told it left; a page coming back with the same id and key in that time takes it up
// again, and so does one whose old connection the relay still thinks open. A page sends its whole presence on every
// connect (`all`), passed on as `{t:'s'}`, so a relay that restarted and forgot everything is filled in again.
// Daily allowance (step 3.9): when Cloudflare refuses the room because the free allowance is used up (or the setting
// PRETEND_FULL is "1", for tests), the page's connection is closed with 4002 so it can say so; a full room closes with 4001.
// Limits: 12 connections a room (the 13th is closed with 4001), a whole presence of 4,096 bytes (a larger patch is
// refused with `{t:'refused'}` and the connection stays: the artifact host refuses such a write too), a message of
// 8,192 bytes (closed with 1009), 30 messages a second on average with bursts to 60 (closed with 4003), and connections
// only from pages on this site's own address (other origins get 403; a client that sends no Origin, such as a script,
// is let in, since it could send any Origin it liked).
// Visitor counts (issue 30, 16 Dec 2026): three numbers per UTC day, kept by one Durable Object `Counts` (see there):
// page views (the page itself is a static file and never runs the Worker; the site's wrapper script sends one
// `POST /v` with no body per page load, answered 204 and counted here; anything else at /v is not counted), rooms opened (a page connecting to an
// empty room) and friends joined (a page connecting to a room someone is already in; a page coming back after a
// drop-out is not counted again). Nothing about a person is read or kept: no address, no browser, no id, no cookie.
// GET /stats gives the daily totals as JSON. /v and /stats use Worker requests from the free plan's daily allowance;
// the page and its files do not, so the page loads even when that allowance is used up.
import { DurableObject } from 'cloudflare:workers';

export const LIMITS = { peers: 12, presence: 4096, message: 8192, rate: 30, burst: 60, window: 32768, grace: 10000, silent: 15000 };
const ROOM_ID = /^\/room\/([A-Za-z0-9]{4,16})$/;
// Counts: days kept, days /stats gives by default, how often one Worker instance sends its page views on, and how long
// it keeps a /stats answer (so neither page loads nor /stats can use up the Durable Object allowance the rooms need).
export const COUNTS = { keep: 400, show: 90, flush: 10000, statsCache: 60000, most: 1000000 };
export const dayOf = t => new Date(t).toISOString().slice(0, 10);
const counts = env => env.COUNTS ? env.COUNTS.getByName('all') : null;
// page views not yet sent on, per day, in this Worker instance: sent at once if nothing was sent in the last 10 s,
// otherwise by a timer at the end of those 10 s, kept alive with waitUntil (well within its 30 s), so a quiet minute
// loses nothing. `timer` is that timer's id while one waits.
const views = { pending: new Map(), sent: 0, timer: null, cache: null, cacheT: 0 };
export function viewsReset() {
  if (views.timer !== null) clearTimeout(views.timer);
  views.pending.clear(); views.sent = 0; views.timer = null; views.cache = null; views.cacheT = 0;
}

// sends every day's views waiting in this instance to Counts; a failure loses them (the allowance is used up)
function flushViews(env) {
  views.sent = Date.now();
  const stub = counts(env), all = [];
  for (const [d, n] of views.pending) {
    views.pending.delete(d);
    if (stub) all.push(Promise.resolve().then(() => stub.add(d, { views: n })).catch(() => { /* lost */ }));
  }
  return Promise.all(all);
}

// one view; never throws, so counting can never break an answer
function countView(env, ctx) {
  try {
    if (!counts(env)) return;
    const day = dayOf(Date.now());
    views.pending.set(day, (views.pending.get(day) || 0) + 1);
    const wait = COUNTS.flush - (Date.now() - views.sent);
    const keep = p => { if (ctx && ctx.waitUntil) ctx.waitUntil(p); };
    if (wait <= 0) { keep(flushViews(env)); return; }
    if (views.timer !== null) return;
    keep(new Promise(done => {
      views.timer = setTimeout(() => { views.timer = null; flushViews(env).then(done, done); }, wait);
    }));
  } catch { /* not counted */ }
}

async function statsAnswer(request, env) {
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  if (request.method !== 'GET') return json({ error: 'GET only' }, 405);
  let stub;
  try { stub = counts(env); } catch { return json({ error: 'counts unavailable, try later' }, 503); }
  if (!stub) return json({ error: 'no counts here' }, 404);
  const now = Date.now();
  if (!views.cache || now - views.cacheT >= COUNTS.statsCache) {
    try { views.cache = await stub.list(COUNTS.keep); views.cacheT = now; } catch { return json({ error: 'counts unavailable, try later' }, 503); }
  }
  const asked = Number(new URL(request.url).searchParams.get('days'));
  const n = Number.isInteger(asked) && asked >= 1 ? Math.min(asked, COUNTS.keep) : COUNTS.show;
  return json({
    about: 'Field of Kings, totals per UTC day: page views (a page loaded in a browser), rooms opened (online games hosted) and friends joined (pages that joined a room someone was in). Nothing about any person is counted or kept.',
    days: views.cache.slice(0, n),
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/v') {
      // a page view, sent by the site's wrapper script (wrapper/page.js) once per page load; only POST counts
      if (request.method !== 'POST') return new Response('POST only', { status: 405, headers: { Allow: 'POST' } });
      countView(env, ctx);
      return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/stats') return statsAnswer(request, env);
    const m = ROOM_ID.exec(url.pathname);
    if (!m) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('A room is reached with a WebSocket', { status: 426 });
    const origin = request.headers.get('Origin');
    if (origin && new URL(origin).host !== url.host) return new Response('Forbidden', { status: 403 });
    if (env.PRETEND_FULL === '1') return refuse(4002, 'full today');
    try {
      return await env.ROOMS.getByName(m[1].toUpperCase()).fetch(request);
    } catch (e) {
      // the free plan's daily allowance used up: Durable Objects fail until midnight UTC
      return refuse(/exceeded|limit|quota|allowance/i.test(String(e && e.message)) ? 4002 : 1011, 'room unavailable');
    }
  },
};

// a WebSocket answered and closed at once, so the page learns why (a refused handshake tells a browser nothing)
function refuse(code, reason) {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.close(code, reason);
  return new Response(null, { status: 101, webSocket: client });
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Answered by Cloudflare without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.rate = new Map();   // ws -> { tokens, t }; forgotten on hibernation, which only resets the count
    this.unread = new Map(); // ws -> characters sent to a page with ?ack=1 that it has not yet said it read; forgotten on hibernation (counts from 0 again)
    this.gone = new Map();   // peer -> { presence, joined, key, timer }: dropped pages whose place is kept for 10 s (a pending timer keeps the room awake)
    this.heard = new Map();  // ws -> when it last sent something; the auto-answered pings count too
    this.checked = 0;
  }

  // Everyone in the room, oldest first, from the connections themselves (so it survives hibernation).
  peers(except) {
    const list = [];
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && !a.replaced && ws !== except) list.push({ ws, a });
    }
    return list.sort((x, y) => x.a.joined - y.a.joined);
  }

  send(ws, msg) { try { ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); } catch { /* closing */ } }

  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const others = this.peers();
    // The page names itself (so it knows its id before the connection opens) with a secret key. Its own id and key take
    // back a place kept after a drop-out, or one whose old connection still looks open; a malformed or taken id gets a new one.
    const q = new URL(request.url).searchParams, asked = q.get('peer'), key = /^[0-9a-f]{16}$/.test(q.get('key') || '') ? q.get('key') : null;
    const well = asked && /^p[0-9a-f]{12}$/.test(asked);
    const old = well && key ? others.find(o => o.a.peer === asked && o.a.key === key) : null;
    const kept = well && key && !old && this.gone.get(asked) && this.gone.get(asked).key === key ? this.gone.get(asked) : null;
    if (others.length - (old ? 1 : 0) + this.gone.size - (kept ? 1 : 0) >= LIMITS.peers) {
      // refused outside hibernation, so the close is queued and reaches the page once it has the connection
      server.accept();
      server.close(4001, 'room full');
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server);
    let back = null;
    if (old) {
      // the old connection drops out of the room at once, and is closed (4000) if it ever speaks again (a close made here,
      // from another connection's handshake, never reached the page under the local runtime)
      back = old.a; old.ws.serializeAttachment({ replaced: true });
      others.splice(others.indexOf(old), 1);
    } else if (kept) { back = kept; clearTimeout(kept.timer); this.gone.delete(asked); }
    const peer = back ? asked : well && !others.some(o => o.a.peer === asked) && !this.gone.has(asked) ? asked : 'p' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const me = { peer, key, joined: back ? back.joined : Date.now() + Math.random() / 1000, presence: back ? back.presence : {}, ack: q.get('ack') === '1', held: [] };
    server.serializeAttachment(me);
    this.heard.set(server, Date.now());
    if (!back) {
      // a room opened (nobody there, nobody's place kept) or a friend joined; told to Counts without waiting for it
      try {
        const p = Promise.resolve().then(() => { const c = counts(this.env); if (c) return c.add(dayOf(Date.now()), others.length || this.gone.size ? { joins: 1 } : { rooms: 1 }); }).catch(() => { /* lost */ });
        if (this.ctx.waitUntil) this.ctx.waitUntil(p);
      } catch { /* not counted */ }
    }
    this.send(server, { t: 'hello', you: peer, peers: others.map(o => ({ peer: o.a.peer, presence: o.a.presence })).concat([{ peer, presence: me.presence }]) });
    if (!back) {
      const join = JSON.stringify({ t: 'join', peer });
      for (const o of others) this.send(o.ws, join);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  allowed(ws) {
    const now = Date.now();
    let r = this.rate.get(ws);
    if (!r) { r = { tokens: LIMITS.burst, t: now }; this.rate.set(ws, r); }
    r.tokens = Math.min(LIMITS.burst, r.tokens + (now - r.t) / 1000 * LIMITS.rate); r.t = now;
    if (r.tokens < 1) return false;
    r.tokens -= 1;
    return true;
  }

  // a presence change for one page: sent, or noted for later while that page has too much unread
  pass(o, sender, out) {
    if (!o.a.ack) { this.send(o.ws, out); return; }
    const unread = this.unread.get(o.ws) || 0;
    if (unread <= LIMITS.window && !o.a.held.length) { this.send(o.ws, out); this.unread.set(o.ws, unread + out.length); return; }
    if (!o.a.held.includes(sender)) { o.a.held.push(sender); o.ws.serializeAttachment(o.a); }
  }

  // a page with ?ack=1 has read this many characters: if it was held back and is now caught up, it gets the newest of everything
  read(ws, n) {
    const unread = Math.max(0, (this.unread.get(ws) || 0) - n);
    this.unread.set(ws, unread);
    const me = ws.deserializeAttachment();
    if (!me || !me.held || !me.held.length || unread > LIMITS.window) return;
    const now = new Map(this.peers(ws).map(o => [o.a.peer, o.a.presence]));
    let sent = unread;
    for (const peer of me.held) if (now.has(peer)) { const m = JSON.stringify({ t: 's', peer, presence: now.get(peer) }); this.send(ws, m); sent += m.length; }
    me.held = [];
    ws.serializeAttachment(me);
    this.unread.set(ws, sent);
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== 'string') return;
    if (message.length > LIMITS.message) { ws.close(1009, 'message too big'); return; }
    if (!this.allowed(ws)) { ws.close(4003, 'too many messages'); return; }
    const now = Date.now();
    this.heard.set(ws, now);
    if (now - this.checked > 2000) { this.checked = now; this.checkSilent(now); }
    if (message.length < 12 && message[0] === 'a') { const n = Number(message.slice(1)); if (n > 0) this.read(ws, n); return; }
    let msg;
    try { msg = JSON.parse(message); } catch { return; }
    if (!msg || msg.t !== 'p' || !msg.patch || typeof msg.patch !== 'object' || Array.isArray(msg.patch)) return;
    const me = ws.deserializeAttachment();
    if (!me || me.replaced) { if (me) ws.close(4000, 'replaced'); return; }
    // `all`: the page's whole presence (sent on every connect), replacing what the room held
    const next = msg.all ? {} : { ...me.presence };
    for (const [k, v] of Object.entries(msg.patch)) { if (v === null || v === undefined) delete next[k]; else next[k] = v; }
    const json = JSON.stringify(next);
    if (new TextEncoder().encode(json).length > LIMITS.presence) { this.send(ws, { t: 'refused', why: 'presence over ' + LIMITS.presence + ' bytes' }); return; }
    me.presence = next;
    ws.serializeAttachment(me);
    const out = JSON.stringify(msg.all ? { t: 's', peer: me.peer, presence: next } : { t: 'p', peer: me.peer, patch: msg.patch });
    for (const o of this.peers(ws)) this.pass(o, me.peer, out);
  }

  // a page that has sent nothing for 15 s, not even a ping, has lost its line: treated as a drop-out
  checkSilent(now) {
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a || a.left || a.replaced) continue;
      const pinged = this.ctx.getWebSocketAutoResponseTimestamp(ws);
      const last = Math.max(this.heard.get(ws) || 0, pinged ? pinged.getTime() : 0);
      if (!last) { this.heard.set(ws, now); continue; }   // the room has just woken: give it time
      if (now - last > LIMITS.silent) { this.leave(ws, 4901); try { ws.close(4901, 'silent'); } catch { /* already */ } }
    }
  }

  // a page's connection ended: told to the others at once after a normal close or the page going away, after 10 s otherwise
  leave(ws, code) {
    const me = ws.deserializeAttachment();
    this.rate.delete(ws); this.unread.delete(ws); this.heard.delete(ws);
    if (!me || me.left) return;
    me.left = true;
    try { ws.serializeAttachment(null); } catch { /* already closed */ }
    if (me.replaced) return;   // the same page, on a new connection
    const out = JSON.stringify({ t: 'leave', peer: me.peer });
    const tell = () => { for (const o of this.peers(ws)) this.send(o.ws, out); };
    if (code === 1000 || code === 1001 || !me.key) { tell(); return; }
    const peer = me.peer;
    this.gone.set(peer, { presence: me.presence, joined: me.joined, key: me.key,
      timer: setTimeout(() => { if (this.gone.has(peer)) { this.gone.delete(peer); tell(); } }, LIMITS.grace) });
  }

  async webSocketClose(ws, code, reason) {
    this.leave(ws, code);
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason); else ws.close();
    } catch { /* already closed */ }
  }

  async webSocketError(ws) { this.leave(ws); }
}

// The visitor counts (issue 30): one object for the whole site (`getByName('all')`), with one record per UTC day,
// `d:<YYYY-MM-DD>` = { views, rooms, joins }, in its own storage (SQLite backend, free plan). Records older than 400 days
// are deleted when a new day starts. Only the Worker and the rooms reach it (by RPC); nothing from a page is stored.
export class Counts extends DurableObject {
  async add(day, what) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !what || typeof what !== 'object') return false;
    const st = this.ctx.storage, key = 'd:' + day;
    const old = await st.get(key);
    const rec = { views: 0, rooms: 0, joins: 0, ...(old || {}) };
    let any = false;
    for (const k of ['views', 'rooms', 'joins']) {
      const n = what[k];
      if (n === undefined) continue;
      if (!Number.isInteger(n) || n < 1 || n > COUNTS.most) return false;
      rec[k] = Math.min(rec[k] + n, Number.MAX_SAFE_INTEGER); any = true;
    }
    if (!any) return false;
    await st.put(key, rec);
    if (!old) {
      const cut = 'd:' + dayOf(Date.parse(day + 'T00:00:00Z') - COUNTS.keep * 86400000);
      const stale = await st.list({ prefix: 'd:', end: cut });
      if (stale.size) await st.delete([...stale.keys()].slice(0, 128));
    }
    return true;
  }

  // newest first, at most n days: [{ day, views, rooms, joins }]
  async list(n) {
    const got = await this.ctx.storage.list({ prefix: 'd:', reverse: true, limit: Math.max(1, Math.min(COUNTS.keep, n | 0)) });
    return [...got].map(([k, v]) => ({ day: k.slice(2), views: v.views || 0, rooms: v.rooms || 0, joins: v.joins || 0 }));
  }
}
