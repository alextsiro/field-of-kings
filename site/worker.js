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
// Limits: 12 connections a room (the 13th is closed with 4001), a whole presence of 4,096 bytes (a larger patch is
// refused with `{t:'refused'}` and the connection stays: the artifact host refuses such a write too), a message of
// 8,192 bytes (closed with 1009), 30 messages a second on average with bursts to 60 (closed with 4003), and connections
// only from pages on this site's own address (other origins get 403; a client that sends no Origin, such as a script,
// is let in, since it could send any Origin it liked).
import { DurableObject } from 'cloudflare:workers';

export const LIMITS = { peers: 12, presence: 4096, message: 8192, rate: 30, burst: 60, window: 32768 };
const ROOM_ID = /^\/room\/([A-Za-z0-9]{4,16})$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = ROOM_ID.exec(url.pathname);
    if (!m) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('A room is reached with a WebSocket', { status: 426 });
    const origin = request.headers.get('Origin');
    if (origin && new URL(origin).host !== url.host) return new Response('Forbidden', { status: 403 });
    return env.ROOMS.getByName(m[1].toUpperCase()).fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Answered by Cloudflare without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.rate = new Map();   // ws -> { tokens, t }; forgotten on hibernation, which only resets the count
    this.unread = new Map(); // ws -> characters sent to a page with ?ack=1 that it has not yet said it read; forgotten on hibernation (counts from 0 again)
  }

  // Everyone in the room, oldest first, from the connections themselves (so it survives hibernation).
  peers(except) {
    const list = [];
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && ws !== except) list.push({ ws, a });
    }
    return list.sort((x, y) => x.a.joined - y.a.joined);
  }

  send(ws, msg) { try { ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); } catch { /* closing */ } }

  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const others = this.peers();
    if (others.length >= LIMITS.peers) {
      // refused outside hibernation, so the close is queued and reaches the page once it has the connection
      server.accept();
      server.close(4001, 'room full');
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server);
    // The page names itself (so it knows its id before the connection opens); a malformed or taken id gets a new one.
    const asked = new URL(request.url).searchParams.get('peer');
    const peer = asked && /^p[0-9a-f]{12}$/.test(asked) && !others.some(o => o.a.peer === asked) ? asked : 'p' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const me = { peer, joined: Date.now() + Math.random() / 1000, presence: {}, ack: new URL(request.url).searchParams.get('ack') === '1', held: [] };
    server.serializeAttachment(me);
    this.send(server, { t: 'hello', you: peer, peers: others.map(o => ({ peer: o.a.peer, presence: o.a.presence })).concat([{ peer, presence: {} }]) });
    const join = JSON.stringify({ t: 'join', peer });
    for (const o of others) this.send(o.ws, join);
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
    if (message.length < 12 && message[0] === 'a') { const n = Number(message.slice(1)); if (n > 0) this.read(ws, n); return; }
    let msg;
    try { msg = JSON.parse(message); } catch { return; }
    if (!msg || msg.t !== 'p' || !msg.patch || typeof msg.patch !== 'object' || Array.isArray(msg.patch)) return;
    const me = ws.deserializeAttachment();
    if (!me) return;
    const next = { ...me.presence };
    for (const [k, v] of Object.entries(msg.patch)) { if (v === null || v === undefined) delete next[k]; else next[k] = v; }
    const json = JSON.stringify(next);
    if (new TextEncoder().encode(json).length > LIMITS.presence) { this.send(ws, { t: 'refused', why: 'presence over ' + LIMITS.presence + ' bytes' }); return; }
    me.presence = next;
    ws.serializeAttachment(me);
    const out = JSON.stringify({ t: 'p', peer: me.peer, patch: msg.patch });
    for (const o of this.peers(ws)) this.pass(o, me.peer, out);
  }

  leave(ws) {
    const me = ws.deserializeAttachment();
    this.rate.delete(ws); this.unread.delete(ws);
    if (!me || me.left) return;
    me.left = true;
    try { ws.serializeAttachment(null); } catch { /* already closed */ }
    const out = JSON.stringify({ t: 'leave', peer: me.peer });
    for (const o of this.peers(ws)) this.send(o.ws, out);
  }

  async webSocketClose(ws, code, reason) {
    this.leave(ws);
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason); else ws.close();
    } catch { /* already closed */ }
  }

  async webSocketError(ws) { this.leave(ws); }
}
