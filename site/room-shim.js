// Field of Kings website: the stand-in for the artifact host's live room (step 2.2). The build puts this in front of the
// game's script. The game asks once, at load, for window.claude.use('room') and then uses three calls: peers(),
// presence(patch) and onPeers(onChange, onClose). Here they talk to the site's relay (worker.js) over one WebSocket to
// /room/<id>. The extra property `link` (the invite address) tells the game it is on the website.
//
// - The room id is in the address (#K7QD2M). A page opened with one connects at once; a page without one connects on its
//   first presence write (the player clicked Host), and the new id is put in the address bar.
// - presence(patch) merges at once into this page's presence (top-level keys; null clears one) and returns a Promise,
//   refused like the artifact host's when the whole presence would pass 4096 bytes. Writes made before the connection is
//   open are sent, as the whole presence, when it opens.
// - peers() lists everyone, this page with sameTab true. A peer whose presence has not changed comes back as the same
//   object (the game compares friends' orders by identity).
// - onChange is called at most once a frame (or every 100 ms in a hidden tab), with { peers }.
// - The round trip to the relay is measured every 5 s into window.__stats.rtt.
// - Flow (step 3.5): the page connects with ?ack=1 and tells the relay every 8 KB or so how much it has read, so a page
//   on a slow line is sent the newest presence instead of a growing queue (the relay then sends a peer's whole presence,
//   {t:'s'}). `backlog` is how much this page has written that has not yet left it, so the host can skip a snapshot.
(() => {
  'use strict';
  const LIMIT = 4096, ID = /^[A-Za-z0-9]{4,16}$/, ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const enc = new TextEncoder();
  const bytes = s => enc.encode(s).length;
  const loc = window.location;
  const base = loc.origin + loc.pathname;
  const fromHash = loc.hash.slice(1);
  let roomId = ID.test(fromHash) ? fromHash.toUpperCase() : null;
  let myPeer = 'p' + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');

  let ws = null, open = false, closed = false, everOpen = false;
  let mine = {}, mineJson = '{}', mineEntry = null;
  const others = new Map();                 // peer id -> { presence, entry } (entry renewed only when presence changes)
  let onChange = null, onClose = null, due = false;
  let unacked = 0, laneOut = 0;              // characters read since the last receipt; bytes waiting in the test lane

  /*TT3*/
  // Test settings for a bad connection (TT3), on this computer only: ?net=delay:120,jitter:40,stall:2/10,kbs:20 in the
  // address. delay and jitter in ms; stall N/M = no traffic for N s every M s; kbs = kilobytes a second each way.
  // Messages keep their order, as on a real WebSocket. The production build leaves this out.
  const NET = (() => {
    if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname)) return null;
    const q = new URLSearchParams(loc.search).get('net');
    if (!q) return null;
    const s = { delay: 0, jitter: 0, stallN: 0, stallM: 0, kbs: 0 };
    for (const part of q.split(',')) {
      const [k, v] = part.split(':');
      if (k === 'stall') { const [n, m] = (v || '').split('/'); s.stallN = +n || 0; s.stallM = +m || 0; }
      else if (k in s) s[k] = +v || 0;
    }
    return s;
  })();
  const t0 = performance.now();
  function lane(deliver) {
    let last = 0, freeAt = 0;
    return msg => {
      const now = performance.now();
      let t = Math.max(last, now + NET.delay + Math.random() * NET.jitter);
      if (NET.kbs > 0) { freeAt = Math.max(freeAt, now) + bytes(msg) / (NET.kbs * 1000) * 1000; t = Math.max(t, freeAt); }
      if (NET.stallN > 0 && NET.stallM > NET.stallN) {
        const ph = ((t - t0) / 1000) % NET.stallM;
        if (ph < NET.stallN) t += (NET.stallN - ph) * 1000;
      }
      last = t;
      setTimeout(() => deliver(msg), Math.max(0, t - now));
    };
  }
  const slowOut = NET && lane(m => { laneOut -= m.length; if (ws && ws.readyState === 1) ws.send(m); });
  const slowIn = NET && lane(m => receive(m));
  if (NET) window.__net = NET;
  /*/TT3*/

  function send(obj) {
    const m = typeof obj === 'string' ? obj : JSON.stringify(obj);
    if (!open) return;
    /*TT3*/ if (NET) { laneOut += m.length; slowOut(m); return; } /*/TT3*/
    ws.send(m);
  }

  function changed() {
    if (due || !onChange) return;
    due = true;
    let fired = false;
    const fire = () => { if (fired) return; fired = true; due = false; if (onChange) onChange({ peers: room.peers() }); };
    if (window.requestAnimationFrame) requestAnimationFrame(fire);
    setTimeout(fire, 100);
  }

  function receive(data) {
    unacked += data.length;
    if (unacked >= 8192) { send('a' + unacked); unacked = 0; }
    if (data === 'pong') { if (pingAt) { const ms = Math.round(performance.now() - pingAt); pingAt = 0; if (window.__stats) window.__stats.rtt = ms; } return; }
    let m;
    try { m = JSON.parse(data); } catch (e) { return; }
    if (m.t === 'hello') {
      if (m.you !== myPeer) { myPeer = m.you; mineEntry = null; }
      others.clear();
      for (const p of m.peers) if (p.peer !== m.you) others.set(p.peer, { presence: p.presence || {}, entry: null });
    } else if (m.t === 'join') {
      if (m.peer !== myPeer) others.set(m.peer, { presence: {}, entry: null });
    } else if (m.t === 'p') {
      const o = others.get(m.peer) || { presence: {}, entry: null };
      const next = { ...o.presence };
      for (const k of Object.keys(m.patch)) { const v = m.patch[k]; if (v === null || v === undefined) delete next[k]; else next[k] = v; }
      o.presence = next; o.entry = null;
      others.set(m.peer, o);
    } else if (m.t === 's') {
      if (m.peer !== myPeer) others.set(m.peer, { presence: m.presence && typeof m.presence === 'object' ? m.presence : {}, entry: null });
    } else if (m.t === 'leave') {
      others.delete(m.peer);
    } else return;
    changed();
  }

  let pingAt = 0, pingTimer = 0;
  function connect() {
    if (ws || closed || !roomId) return;
    const url = (loc.protocol === 'https:' ? 'wss://' : 'ws://') + loc.host + '/room/' + roomId + '?peer=' + myPeer + '&ack=1';
    ws = new WebSocket(url);
    ws.onopen = () => {
      open = true; everOpen = true;
      if (mineJson !== '{}') send({ t: 'p', patch: mine });
      pingTimer = setInterval(() => { if (open && !pingAt) { pingAt = performance.now(); send('ping'); } }, 5000);
    };
    ws.onmessage = e => {
      if (typeof e.data !== 'string') return;
      /*TT3*/ if (NET) { slowIn(e.data); return; } /*/TT3*/
      receive(e.data);
    };
    ws.onclose = () => {
      open = false; ws = null; clearInterval(pingTimer);
      if (closed) return;
      closed = true;
      others.clear();
      if (onClose) onClose();
    };
  }

  function newId() {
    const r = crypto.getRandomValues(new Uint8Array(6));
    return Array.from(r, b => ALPHA[b % ALPHA.length]).join('');
  }

  const room = {
    get link() { return roomId ? base + '#' + roomId : base; },
    get roomId() { return roomId; },
    get backlog() { return (ws ? ws.bufferedAmount : 0) + laneOut; },
    peers() {
      if (!mineEntry) mineEntry = { peer: myPeer, sameTab: true, presence: mine };
      const list = [];
      for (const [peer, o] of others) { if (!o.entry) o.entry = { peer, sameTab: false, presence: o.presence }; list.push(o.entry); }
      list.push(mineEntry);
      return list;
    },
    presence(patch) {
      if (closed) return Promise.reject(new Error('not connected'));
      const next = { ...mine };
      for (const k of Object.keys(patch || {})) { const v = patch[k]; if (v === null || v === undefined) delete next[k]; else next[k] = v; }
      const json = JSON.stringify(next);
      if (bytes(json) > LIMIT) return Promise.reject(new Error('presence over ' + LIMIT + ' bytes'));
      if (json === mineJson) return Promise.resolve();
      mine = next; mineJson = json; mineEntry = null;
      if (!roomId && json !== '{}') {
        roomId = newId();
        try { history.replaceState(history.state, '', '#' + roomId); } catch (e) { /* the address keeps its old form */ }
      }
      // JSON drops undefined, so a key cleared with undefined travels as null
      if (open) send({ t: 'p', patch: Object.fromEntries(Object.keys(patch).map(k => [k, patch[k] === undefined ? null : patch[k]])) }); else connect();
      changed();
      return Promise.resolve();
    },
    onPeers(cb, closeCb) { onChange = cb; onClose = closeCb; },
  };

  connect();
  const use = name => Promise.resolve(name === 'room' ? room : null);
  try { Object.defineProperty(window, 'claude', { value: Object.freeze({ use }), configurable: true }); } catch (e) { window.claude = { use }; }
})();
