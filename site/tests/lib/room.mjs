// A stand-in for the artifact host's live room, in memory, for tests that run several game pages in one Node process.
// It offers the three calls the game uses: peers(), presence(patch) and onPeers(onChange, onClose).
// Presence patches merge by top-level key and null clears a key, as on the artifact page. A page's whole presence
// may not pass 4096 bytes: a larger write is refused and counted. Changes reach the other pages when flush() is called,
// in order and with nothing lost (a perfect connection).
export function makeHub({ limit = 4096 } = {}) {
  const pages = new Map();   // peer id -> { presence, json, bytes, cb, maxBytes, maxPatch, writes, refused, dirty }
  const hub = {
    limit,
    join(peer) {
      const me = { peer, presence: {}, json: '{}', cb: null, onClose: null, maxBytes: 0, maxPatch: 0, writes: 0, refused: 0, dirty: true, copies: new Map() };
      pages.set(peer, me);
      for (const p of pages.values()) p.dirty = true;
      const view = () => [...pages.values()].map(p => {
        // each page sees its own copy of the others' presence, renewed only when it changed (as parsed messages would be)
        let c = me.copies.get(p.peer);
        if (!c || c.json !== p.json) { c = { json: p.json, value: JSON.parse(p.json) }; me.copies.set(p.peer, c); }
        return { peer: p.peer, sameTab: p === me, presence: c.value };
      });
      me.view = view;
      return {
        peers: view,
        presence(patch) {
          const next = { ...me.presence };
          for (const [k, v] of Object.entries(patch)) { if (v === null || v === undefined) delete next[k]; else next[k] = v; }
          const json = JSON.stringify(next), bytes = Buffer.byteLength(json), pb = Buffer.byteLength(JSON.stringify(patch));
          me.writes++;
          if (bytes > limit) { me.refused++; return Promise.reject(new Error('presence over ' + limit + ' bytes: ' + bytes)); }
          me.presence = JSON.parse(json); me.json = json;
          if (bytes > me.maxBytes) me.maxBytes = bytes;
          if (pb > me.maxPatch) me.maxPatch = pb;
          for (const p of pages.values()) p.dirty = true;
          return Promise.resolve();
        },
        onPeers(cb, onClose) { me.cb = cb; me.onClose = onClose; },
      };
    },
    // a peer that is only a presence entry (no game page behind it)
    fake(peer, presence) { const r = hub.join(peer); r.presence(presence); return r; },
    leave(peer) { pages.delete(peer); for (const p of pages.values()) p.dirty = true; },
    // tell every page whose view changed
    flush() { for (const p of [...pages.values()]) if (p.dirty && p.cb) { p.dirty = false; p.cb({ peers: p.view() }); } },
    stats(peer) { const p = pages.get(peer); return { maxBytes: p.maxBytes, maxPatch: p.maxPatch, writes: p.writes, refused: p.refused }; },
    presenceOf(peer) { return pages.get(peer).presence; },
  };
  return hub;
}
