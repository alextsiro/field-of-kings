// Scripted players for testing the relay without browsers (TT6).
// - shimPage(siteUrl, hash): runs the real site/room-shim.js in Node with a stand-in window, and returns the room object
//   the game would get (peers, presence, onPeers, link). Used to check the stand-in call by call against lib/room.mjs.
// - rawPlayer(wsUrl, room, opts): one plain WebSocket speaking the relay's protocol, recording every message with the
//   time it arrived. Used for load: a host sending a 3.4 KB presence patch every 0.1 s, friends an order now and then.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHIM = fs.readFileSync(path.join(SITE, 'room-shim.js'), 'utf8');

export async function shimPage(siteUrl, hash = '') {
  const loc = new URL(siteUrl + '/' + (hash ? '#' + hash : ''));
  const win = {
    location: { origin: loc.origin, pathname: loc.pathname, hash: loc.hash, protocol: loc.protocol, host: loc.host, hostname: loc.hostname, search: loc.search },
    __stats: { rtt: null },
  };
  const history = { state: null, replaceState(s, t, u) { win.location.hash = u; } };
  // eslint-disable-next-line no-new-func
  new Function('window', 'history', 'WebSocket', 'performance', 'crypto', 'TextEncoder', 'setTimeout', 'setInterval', 'clearInterval', 'URLSearchParams', SHIM + '\n//# sourceURL=site/room-shim.js')(
    win, history, WebSocket, performance, crypto, TextEncoder, setTimeout, setInterval, clearInterval, URLSearchParams);
  const room = await win.claude.use('room');
  return { room, win };
}

// With ack, it connects with ?ack=1 and tells the relay how much it has read every 8 KB, as the stand-in does (step 3.5).
export function rawPlayer(wsUrl, room, { peer, key, origin, ack } = {}) {
  const q = [peer ? 'peer=' + peer : '', key ? 'key=' + key : '', ack ? 'ack=1' : ''].filter(Boolean).join('&');
  const url = wsUrl + '/room/' + room + (q ? '?' + q : '');
  const ws = origin ? new WebSocket(url, { headers: { Origin: origin } }) : new WebSocket(url);
  const p = { ws, id: null, got: [], closed: null, refused: 0, open: false };
  p.ready = new Promise((res, reject) => {
    const timer = setTimeout(() => reject(new Error('no hello in 10 s')), 10000);
    const resolve = v => { clearTimeout(timer); res(v); };
    let unread = 0;
    ws.onmessage = e => {
      const at = performance.now();
      if (ack) { unread += e.data.length; if (unread >= 8192) { ws.send('a' + unread); unread = 0; } }
      if (e.data === 'pong') { p.got.push({ at, m: 'pong' }); return; }
      const m = JSON.parse(e.data);
      if (m.t === 'hello') { p.id = m.you; p.hello = m; resolve(p); }
      if (m.t === 'refused') p.refused++;
      p.got.push({ at, m });
    };
    ws.onopen = () => { p.open = true; };
    ws.onclose = e => { p.closed = { code: e.code, reason: e.reason }; resolve(p); };
    ws.onerror = () => { /* onclose follows */ };
  });
  p.patch = patch => ws.send(JSON.stringify({ t: 'p', patch }));
  p.close = () => { try { ws.close(1000); } catch { /* already */ } };
  return p;
}

// A host's snapshot-sized patch (about `size` bytes in all) carrying a sequence number and its send time.
export function bigPatch(seq, size = 3400) {
  const sent = performance.now();
  const head = JSON.stringify({ snap: { s: seq, sent, rows: '' } }).length;
  return { snap: { s: seq, sent, rows: 'x'.repeat(Math.max(0, size - head)) } };
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export function pct(a, q) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; }
