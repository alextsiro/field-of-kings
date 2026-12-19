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
// Battles (issue 130, 19 Dec 2026): battles started and finished per UTC day, by play (solo, online) and mode (classic,
// team, bots, ffa, challenge, lesson). The wrapper script sends `POST /b?started-<play>-<mode>` when the page that runs
// a battle (solo, or the host's page) starts one and `POST /b?finished-<play>-<mode>` when its end screen comes (friends'
// and watchers' pages never send). Only the fixed list BATTLES is accepted, one count a request, no body; anything else
// gets 400 (405 for other methods) and is not counted. They wait in the Worker with the page views (10 s, one timer).
// Public games (issue 29): a host may list its lobby of the new modes on one site-wide list (the Durable Object
// `Directory`, a single one named "all"). The page never writes the list: the room reads the host's own lobby entry
// (its presence `g` with pub 1, phase 'lobby' and an open place) and tells the list, so a page cannot list a room that does
// not exist. The entry leaves the list when the switch goes off, no open place is left, the battle starts or the host's page
// leaves; a room still listed sends it again every 2 minutes (an alarm), and the list forgets an entry not heard of for
// 3 minutes. At most 2 public lobbies per internet address and 30 entries (the oldest go), newest first; a name that fails
// the word filter is listed as "A player". GET /lobbies reads the list, kept 10 s in the Worker's memory. Every request to
// the list counts towards a daily cap (20% of the free plan's 100,000 Durable Object requests); past it the list answers
// { rest: true } until midnight UTC, and invite links and battles keep the rest. A room tells the list at most once every
// 5 s (DIR.gap): changes in between wait and only the newest is sent when the 5 s are up (a host flicking the switch costs
// the list one request in 5 s, not one per message); a room told 409 (the list resting) asks nothing more until the next
// UTC day, its heartbeat included.
import { DurableObject } from 'cloudflare:workers';

export const LIMITS = { peers: 12, presence: 4096, message: 8192, rate: 30, burst: 60, window: 32768, grace: 10000, silent: 15000 };
const ROOM_ID = /^\/room\/([A-Za-z0-9]{4,16})$/;
// Counts: days kept, days /stats gives by default, how often one Worker instance sends its page views on, and how long
// it keeps a /stats answer (so neither page loads nor /stats can use up the Durable Object allowance the rooms need).
export const COUNTS = { keep: 400, show: 90, flush: 10000, statsCache: 60000, most: 1000000 };
export const dayOf = t => new Date(t).toISOString().slice(0, 10);
const counts = env => env.COUNTS ? env.COUNTS.getByName('all') : null;
// the battle counts (issue 130): every key a page may send, and the totals a day keeps
export const BATTLE_KINDS = ['solo-classic', 'solo-team', 'solo-bots', 'solo-ffa', 'solo-challenge', 'solo-lesson', 'online-classic', 'online-team', 'online-bots', 'online-ffa'];
export const BATTLES = [...BATTLE_KINDS.map(k => 'started-' + k), ...BATTLE_KINDS.map(k => 'finished-' + k)];
const FIELDS = ['views', 'rooms', 'joins', ...BATTLES];
// page views (and battles) not yet sent on, per day, in this Worker instance: sent at once if nothing was sent in the last 10 s,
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
  for (const [d, what] of views.pending) {
    views.pending.delete(d);
    if (stub) all.push(Promise.resolve().then(() => stub.add(d, what)).catch(() => { /* lost */ }));
  }
  return Promise.all(all);
}

// one view (or one battle started or finished, `field` one of BATTLES); never throws, so counting can never break an answer
function countView(env, ctx, field = 'views') {
  try {
    if (!counts(env)) return;
    const day = dayOf(Date.now()), what = views.pending.get(day) || {};
    what[field] = (what[field] || 0) + 1;
    views.pending.set(day, what);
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
    about: 'Field of Kings, totals per UTC day: page views (a page loaded in a browser), rooms opened (online games hosted), friends joined (pages that joined a room someone was in), and battles started and finished, solo or online, by mode (counted by the page that runs the battle: solo, or the host page). Nothing about any person is counted or kept.',
    days: views.cache.slice(0, n),
  });
}

export const DIR = { ttl: 180000, beat: 120000, perAddr: 2, keep: 30, day: 20000, cache: 10000, gap: 5000 };

// The name filter: a crude word list (letters only, common look-alike digits read as letters). Stems are found anywhere in
// the name; words only as a whole word, since they hide inside ordinary names (Hancock, Dickens, grape).
const STEMS = ['fuck', 'fuk', 'shit', 'cunt', 'nigg', 'nigga', 'fagg', 'bitch', 'whore', 'slut', 'nazi', 'hitler', 'penis', 'vagina',
  'twat', 'wank', 'retard', 'kike', 'porn', 'pussy', 'dildo', 'rapist', 'bastard', 'asshole', 'jizz', 'cumshot', 'molest', 'pedo'];
const WORDS = ['ass', 'arse', 'cock', 'dick', 'fag', 'rape', 'spic', 'chink', 'sex', 'tits', 'cum', 'kkk', 'nsfw', 'isis', 'jew', 'gay', 'homo', 'coon'];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i' };
export function nameOk(v) {
  const n = String(v).toLowerCase().replace(/[0-9@$!]/g, c => LEET[c] || c);
  const flat = n.replace(/[^\p{L}]/gu, ''), words = n.split(/[^\p{L}]+/u);
  return !STEMS.some(w => flat.includes(w)) && !words.some(w => WORDS.includes(w)) && !WORDS.some(w => flat === w);
}
// a name as the game cleans it (letters, digits, space, _ . ' -, at most 16), and "A player" when empty or filtered
export function cleanName(v) {
  const s = typeof v === 'string' ? v.replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) : '';
  return s && nameOk(s) ? s : 'A player';
}
const KIND_OK = ['team', 'bots', 'ffa'], WORD_OK = /^[a-z]{1,12}$/;
// The list's entry for one host's presence, or null when that lobby is not public and open. Read from the lobby data the
// game itself sends (g: v 2, role 'host', pub 1, ph 'lobby', sl: places [k, team, nation, level, handicap, peer, name], ru).
export function lobbyEntry(g) {
  if (!g || typeof g !== 'object' || g.v !== 2 || g.role !== 'host' || g.pub !== 1 || g.ph !== 'lobby' || !/^[A-Z]{4}$/.test(g.code) || !Array.isArray(g.sl)) return null;
  const sl = g.sl.slice(0, 8).filter(x => Array.isArray(x) && typeof x[0] === 'string' && 'hopa'.includes(x[0]) && x[0].length === 1);
  const free = sl.filter(x => x[0] === 'o').length;
  if (!free) return null;
  const h = sl.find(x => x[0] === 'h'), ru = g.ru && typeof g.ru === 'object' ? g.ru : {};
  const facs = [...new Set(sl.filter(x => x[0] !== 'o' && WORD_OK.test(x[2])).map(x => x[2]))];
  return { nm: cleanName(h && h[6]), kind: KIND_OK.includes(g.kind) ? g.kind : 'team', map: WORD_OK.test(g.map) ? g.map : 'plain', n: sl.length, facs, free,
    obj: ru.o ? 1 : 0, fl: Math.min(3, Math.max(0, Number(ru.f) | 0)), bv: typeof g.bv === 'string' ? g.bv.slice(0, 40) : '' };
}

// the list, kept 10 s in this Worker's memory so a crowd looking at it costs the Directory one request in ten seconds
let listed = { t: -Infinity, body: '' };
export function forgetList() { listed = { t: -Infinity, body: '' }; }
async function lobbies(env) {
  const now = Date.now();
  if (now - listed.t >= DIR.cache) {
    let body;
    try { const r = await env.DIRECTORY.getByName('all').fetch('https://directory/list'); body = await r.text(); }
    catch (e) { body = JSON.stringify({ rest: true, games: [] }); }   // the daily allowance used up, or the list unreachable
    listed = { t: now, body };
  }
  return new Response(listed.body, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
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
    if (url.pathname === '/b') {
      // a battle started or finished (issue 130), sent by the wrapper script on the page that runs it: one of BATTLES, no body
      if (request.method !== 'POST') return new Response('POST only', { status: 405, headers: { Allow: 'POST' } });
      const field = url.search.slice(1), len = request.headers.get('Content-Length');
      if (!BATTLES.includes(field) || (len && len !== '0')) return new Response('Not counted', { status: 400 });
      countView(env, ctx, field);
      return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/stats') return statsAnswer(request, env);
    if (url.pathname === '/lobbies' && env.DIRECTORY) return request.method === 'GET' ? lobbies(env) : new Response('GET only', { status: 405 });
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
    const rid = (ROOM_ID.exec(new URL(request.url).pathname) || [])[1];
    // owner: the room's first page (on the site, the page that made the room), the only one whose lobby may be listed;
    // kept on its connection (so through hibernation) and when it takes its place back
    const me = { peer, key, joined: back ? back.joined : Date.now() + Math.random() / 1000, presence: back ? back.presence : {}, ack: q.get('ack') === '1', held: [],
      room: rid ? rid.toUpperCase() : '', ip: (request.headers.get('CF-Connecting-IP') || '').slice(0, 64), owner: back ? !!back.owner : !others.length && !this.gone.size,
      ...(back && back.owner && back.pub ? { pub: back.pub } : {}) };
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
    const told = msg.all || 'g' in msg.patch ? this.publish(me) : null;
    ws.serializeAttachment(me);
    const out = JSON.stringify(msg.all ? { t: 's', peer: me.peer, presence: next } : { t: 'p', peer: me.peer, patch: msg.patch });
    for (const o of this.peers(ws)) this.pass(o, me.peer, out);
    if (told) await told;   // after passing it on: waiting for the list never holds back or reorders presence
  }

  // issue 29: this page's public lobby entry is (re)listed, or unlisted, when it changes; me.pub (on its connection, so a
  // hibernating room keeps it) is the entry wanted. Decided at once (the caller saves me); told to the list in order, at
  // most once every DIR.gap: a change within the gap waits for one trailing write of the newest state (sync).
  publish(me) {
    const e = lobbyEntry(me.presence.g), key = e ? JSON.stringify(e) : '';
    if (!me.owner || key === (me.pub || '') || !me.room || !(this.env && this.env.DIRECTORY)) return null;   // only the owner's lobby is listed
    me.pub = key;
    if (e) this.beat();
    return this.sync(me);
  }

  // the room's list entry brought to `me.pub`: now if the last request was DIR.gap ago, else once the gap is up
  sync(me) {
    if (this.resting()) return null;
    const now = Date.now(), wait = (this.toldAt || -Infinity) + DIR.gap - now;
    if (wait > 0) {
      this.want = me;   // the newest owner record; the trailing write reads its connection again if it is still there
      if (!this.later) this.later = setTimeout(() => { this.later = null; const m = this.ownerNow() || this.want; this.want = null; if (m) this.sync(m); }, wait);
      return null;
    }
    const key = me.pub || '';
    if (this.sent !== undefined && key === this.sent) return null;   // back where the list already is: nothing to tell
    this.toldAt = now; this.sent = key;
    return key ? this.tellList('put', { room: me.room, ip: me.ip, e: JSON.parse(key) }) : this.tellList('del', { room: me.room });
  }

  // the owner's connection as saved now (its newest wanted entry), or null when it has left
  ownerNow() {
    for (const { a } of this.peers()) if (a.owner && a.room) return a;
    return null;
  }

  // told 409 today (the list is resting): no request until the next UTC day
  resting() { return !!this.restDay && this.restDay === new Date(Date.now()).toISOString().slice(0, 10); }

  // requests to the list go one after another, so an unlisting never overtakes the listing before it
  tellList(what, body) {
    const dir = this.env && this.env.DIRECTORY;
    if (!dir) return Promise.resolve(null);
    const go = async () => {
      if (this.resting()) return null;   // a 409 earlier today: nothing more until tomorrow
      try {
        const r = await dir.getByName('all').fetch('https://directory/' + what, { method: 'POST', body: JSON.stringify(body) });
        if (r.status === 409) this.restDay = new Date(Date.now()).toISOString().slice(0, 10);
        return r.status;
      } catch { return null; }   // the list is unreachable: the game goes on
    };
    return (this.told = (this.told || Promise.resolve()).then(go));
  }

  beat() { try { this.ctx.storage.setAlarm(Date.now() + DIR.beat); } catch { /* no alarms here */ } }

  // every 2 minutes while a lobby here is listed: its entry again, so the list knows the host is still there
  async alarm() {
    let any = false;
    if (this.resting()) return;   // the list rests until the next UTC day: no heartbeat either (the entry expires there anyway)
    for (const { a } of this.peers()) if (a.owner && a.pub && a.room) { any = true; this.toldAt = Date.now(); this.sent = a.pub; await this.tellList('put', { room: a.room, ip: a.ip, e: JSON.parse(a.pub) }); }
    if (any) this.beat();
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
    let off = null;
    if (me.owner && me.room) {
      // the owner's page left: a waiting write is dropped, and the room comes off the list at once if the list has it (an
      // unlisting always follows a listing, which waited its turn, so leaving adds at most one request per listing)
      if (this.later) { clearTimeout(this.later); this.later = null; this.want = null; }
      if (this.sent === undefined ? me.pub : this.sent) { this.sent = ''; this.toldAt = Date.now(); off = this.tellList('del', { room: me.room }); }
    }
    const out = JSON.stringify({ t: 'leave', peer: me.peer });
    const tell = () => { for (const o of this.peers(ws)) this.send(o.ws, out); };
    if (code === 1000 || code === 1001 || !me.key) { tell(); return off; }
    const peer = me.peer;
    this.gone.set(peer, { presence: me.presence, joined: me.joined, key: me.key, owner: me.owner,
      timer: setTimeout(() => { if (this.gone.has(peer)) { this.gone.delete(peer); tell(); } }, LIMITS.grace) });
    return off;
  }

  async webSocketClose(ws, code, reason) {
    const off = this.leave(ws, code);
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason); else ws.close();
    } catch { /* already closed */ }
    if (off) await off;   // the unlisting awaited, so the room is not put to sleep with it unsent
  }

  async webSocketError(ws) { const off = this.leave(ws); if (off) await off; }
}

// issue 29: the site-wide list of public lobbies (one object, "all"). Its state is one small record in storage
// { list: [{ room, ip, t, e }] newest first, day: 'YYYY-MM-DD' (UTC), n: requests today }, read once per wake-up.
// POST /put { room, ip, e }: list or renew a room (refused 429 past 2 rooms an address, 409 while resting); POST /del { room };
// GET /list: { rest, games: [entry + room] }. Entries not renewed for 3 minutes are dropped when read.
export class Directory extends DurableObject {
  async state() {
    if (!this.s) this.s = (await this.ctx.storage.get('s')) || { list: [], day: '', n: 0 };
    return this.s;
  }

  async fetch(request) {
    const s = await this.state(), now = Date.now(), day = new Date(now).toISOString().slice(0, 10), what = new URL(request.url).pathname.slice(1);
    if (s.day !== day) { s.day = day; s.n = 0; }
    s.n++;
    const rest = s.n > DIR.day, before = s.list.length;
    s.list = s.list.filter(x => now - x.t < DIR.ttl);
    let changed = s.list.length !== before, out = { ok: 1 }, status = 200;
    if (what === 'list') out = { rest, games: rest ? [] : s.list.map(x => ({ ...x.e, room: x.room })) };
    else if (what === 'put' || what === 'del') {
      let b = null;
      try { b = await request.json(); } catch { b = null; }
      const room = b && typeof b.room === 'string' && /^[A-Z0-9]{4,16}$/.test(b.room) ? b.room : null;
      const old = room ? s.list.find(x => x.room === room) : null;
      if (!room) status = 400;
      else if (what === 'del') { if (old) { s.list = s.list.filter(x => x !== old); changed = true; } }
      else if (rest) status = 409;
      else {
        const ip = typeof b.ip === 'string' ? b.ip : '', e = b.e;
        if (!old && ip && s.list.filter(x => x.ip === ip).length >= DIR.perAddr) status = 429;
        else if (!e || typeof e !== 'object') status = 400;
        else {
          const entry = { nm: cleanName(e.nm), kind: KIND_OK.includes(e.kind) ? e.kind : 'team', map: WORD_OK.test(e.map) ? e.map : 'plain', n: Math.min(8, Math.max(0, Number(e.n) | 0)),
            facs: Array.isArray(e.facs) ? e.facs.filter(f => WORD_OK.test(f)).slice(0, 8) : [], free: Math.min(8, Math.max(0, Number(e.free) | 0)), obj: e.obj ? 1 : 0,
            fl: Math.min(3, Math.max(0, Number(e.fl) | 0)), bv: typeof e.bv === 'string' ? e.bv.slice(0, 40) : '' };
          // a renewal keeps its place; a new room goes first, and the oldest beyond 30 go
          const item = { room, ip, t: now, e: entry };
          if (old) s.list[s.list.indexOf(old)] = item; else s.list = [item].concat(s.list).slice(0, DIR.keep);
          changed = true;
        }
      }
      if (status !== 200) out = { ok: 0, rest };
    } else status = 404;
    // written when the list changed, and every 50 requests for the day's count (a restart forgets at most 49)
    if (changed || s.n % 50 === 0 || s.n === DIR.day + 1) await this.ctx.storage.put('s', s);
    return new Response(JSON.stringify(out), { status, headers: { 'Content-Type': 'application/json' } });
  }
}

// The visitor counts (issue 30): one object for the whole site (`getByName('all')`), with one record per UTC day,
// `d:<YYYY-MM-DD>` = { views, rooms, joins } and, once a battle is counted that day (issue 130), its keys from BATTLES,
// in its own storage (SQLite backend, free plan). Records older than 400 days are deleted when a new day starts. Only the Worker and the rooms reach it (by RPC); nothing from a page is stored.
export class Counts extends DurableObject {
  async add(day, what) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !what || typeof what !== 'object') return false;
    const st = this.ctx.storage, key = 'd:' + day;
    const old = await st.get(key);
    const rec = { views: 0, rooms: 0, joins: 0, ...(old || {}) };
    let any = false;
    for (const k of FIELDS) {
      const n = what[k];
      if (n === undefined) continue;
      if (!Number.isInteger(n) || n < 1 || n > COUNTS.most) return false;
      rec[k] = Math.min((rec[k] || 0) + n, Number.MAX_SAFE_INTEGER); any = true;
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

  // newest first, at most n days: [{ day, views, rooms, joins, started: { <kind>: n }, finished: { <kind>: n } }], every
  // kind of BATTLE_KINDS given, 0 when not counted (so days before issue 130 read as zero)
  async list(n) {
    const got = await this.ctx.storage.list({ prefix: 'd:', reverse: true, limit: Math.max(1, Math.min(COUNTS.keep, n | 0)) });
    const by = (v, e) => Object.fromEntries(BATTLE_KINDS.map(k => [k, v[e + '-' + k] || 0]));
    return [...got].map(([k, v]) => ({ day: k.slice(2), views: v.views || 0, rooms: v.rooms || 0, joins: v.joins || 0, started: by(v, 'started'), finished: by(v, 'finished') }));
  }
}
