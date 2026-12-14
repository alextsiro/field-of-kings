// T1.4 and T1.5: the host's snapshots in the largest battle, and whether a friend's page ends up with the host's battle.
// Two real game pages run in this process, a host and one friend, joined by the in-memory room of lib/room.mjs; six more
// friends are presence entries only. The battle is eight armies and 72 units, all against all, with the computer giving
// every army's orders on the host's page. Delivery is perfect: every message arrives at once and in order.
//
// The loop below does what the page's frame() does for the battle and the network (countdown, update, a snapshot part
// every 0.1 s, the friend's replicaUpdate), without the drawing. If frame() changes, change this with it.
// At 20 s of battle the host pauses for three seconds (D4): every part then carries the pause, so the largest write
// includes it; the friend's page must show the pause and stand still, and the host's battle time must not move.
import { load, mulberry32, GAME } from './lib/load.mjs';
import { HARNESS } from './lib/harness.mjs';
import { makeHub } from './lib/room.mjs';

const tick = () => new Promise(r => setImmediate(r));
const ID = i => '0f8fad5b-d9cb-469f-a165-70867728950' + i;   // peer ids as long as a UUID, so the host's entry is realistically large
const median = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0; };

export async function runT145({ nation = 'persia', seed = 4242 } = {}) {
  const hub = makeHub();
  const clock = { t: 0 };   // both pages share one clock, advanced by the loop
  const page = async peer => {
    const room = hub.join(peer);
    const E = load(GAME, { extra: HARNESS, claude: { use: async () => room }, now: () => clock.t });
    await tick(); await tick();
    if (!E('!!net.room')) throw new Error('the page did not take the room');
    return E;
  };
  Math.random = mulberry32(seed);
  const H = await page(ID(0)), G = await page(ID(1));

  // the host's page: an eight-place game in the battle phase, places 1 to 7 held by friends
  const kinds = [['h', 0]].concat(Array.from({ length: 7 }, (_, i) => ['p', ID(i + 1)]));
  H(`(() => {
    KIND = 'ffa'; rules = { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 1 };
    LINEUP = { kind: 'ffa', map: 'crossroads', sw: 0, sl: __slots(${JSON.stringify(Array(8).fill(nation))}, null, ${JSON.stringify(kinds)}) };
    Object.assign(net, { v2: true, state: 'setup', role: 'host', ph: 'muster', code: 'TEST', round: 1, wantRe: false, startPending: false, startData: null, parts: null });
    net.seen = new Map(); net.oSeen = new Map(); net.abSeen = new Map();
    const armies = buildArmies(LINEUP, 0);
    launchN(armies, armies.map(a => fullSpec(a)));
    humanArmies = () => [];   // the computer gives every army's orders, standing in for eight people
  })()`);
  // the friend's page, as after joining place 1 and reaching the muster
  G(`(() => {
    Object.assign(net, { v2: true, state: 'setup', role: 'guest', code: 'TEST', foe: ${JSON.stringify(ID(0))}, slot: 1, lastSnap: 0, orderSeq: 0, round: 0, startedRound: 0, wantRe: false, abReq: 0, readyArmy: null });
    net.orders = new Map();
    setPresence({ g: guestNG(), snap: null });
  })()`);
  for (let i = 2; i < 8; i++) hub.fake(ID(i), { g: { v: 2, code: 'TEST', role: 'guest', slot: i, fac: nation, o: [], ab: 0, started: 1, re: 0 } });
  const startBytes = hub.stats(ID(0)).maxBytes;   // the host's entry while it carries the start (eight armies)
  hub.flush(); hub.flush(); hub.flush();
  if (G('net.state') !== 'playing' || G('mode') !== 'guest') throw new Error('the friend did not start the battle: ' + G('net.state'));
  if (H('net.startPending')) throw new Error('the host is still waiting for the start to be confirmed');
  const units = H('regs.length');
  if (G('regs.length') !== units) throw new Error('the friend built a different battle');

  const hostFrame = `(() => { const real = 1 / 30;
    if (started && countdown > 0 && !(net.startPending)) countdown = Math.max(0, countdown - real);
    if (started && !over && !countdown && !paused) update(real); else if (started && over) update(real * 0.5);
    if (net.state === 'playing' && !net.startPending) { net.snapT -= real; if (net.snapT <= 1e-6) { net.snapT = Math.max(0, net.snapT + 0.1); sendSnap(); return net.parts.length * 100 + net.part; } }
    return 0; })()`;
  const guestFrame = `if (!paused || over) replicaUpdate(over ? (1 / 30) * 0.5 : 1 / 30)`;
  // how far the friend's page draws moving units from where they really are (weak point W3, measured with perfect delivery)
  const truth = `JSON.stringify(regs.filter(r => r.alive && !r.wait).map(r => [r.id, r.x, r.y, r.spd || 0]))`;
  const drawn = `JSON.stringify(regs.map(r => [r.id, r.x, r.y]))`;

  let frames = 0, maxParts = 0, snaps = 0, overAt = -1, pzAt = -1;
  const pause = { asked: false, friendPaused: 0, friendText: '', hostTimeStill: false, friendStill: false, resumed: false };
  const pos = `JSON.stringify(regs.map(r => [Math.round(r.x * 100), Math.round(r.y * 100)]))`;
  const partCounts = [], lag = [], rounds = [], lastSent = {};   // rounds: seconds between two sendings of the same part
  while (frames < 30 * 1500) {
    clock.t += 1000 / 30;
    const sent = H(hostFrame), parts = Math.floor(sent / 100), part = sent % 100;
    if (parts) {
      snaps++; partCounts.push(parts); if (parts > maxParts) maxParts = parts;
      if (lastSent[part] != null) rounds.push((clock.t - lastSent[part]) / 1000);
      lastSent[part] = clock.t;
    }
    hub.flush();
    G(guestFrame);
    frames++;
    // the pause: asked at 20 s of battle, checked half a second and 2.5 s in, ended at 3 s
    if (pzAt < 0 && !H('over') && H('countdown') === 0 && H('time') >= 20) { H('pauseSet(myArmy, true)'); pause.asked = H('paused'); pzAt = frames; pause.t0 = H('time'); }
    if (pzAt >= 0 && frames === pzAt + 15) { pause.friendPaused = G('paused') ? 1 : 0; pause.friendText = G('pauseText()'); pause.p0 = G(pos); }
    if (pzAt >= 0 && frames === pzAt + 75) { pause.hostTimeStill = H('time') === pause.t0; pause.friendStill = G(pos) === pause.p0 && G('paused'); }
    if (pzAt >= 0 && frames === pzAt + 90) { H('pauseSet(-1, false)'); }
    if (pzAt >= 0 && frames === pzAt + 105) pause.resumed = !H('paused') && !G('paused') && H('time') > pause.t0;
    if (frames % 30 === 0 && !H('over') && H('countdown') === 0) {
      const g = new Map(JSON.parse(G(drawn)).map(e => [e[0], e]));
      for (const [id, x, y, spd] of JSON.parse(H(truth))) if (spd > 5) { const d = g.get(id); lag.push(Math.hypot(d[1] - x, d[2] - y)); }
    }
    if (H('over') && overAt < 0) overAt = frames;
    if (overAt >= 0 && frames - overAt > 60) break;   // two more seconds after the end, as the pages go on running
  }
  if (overAt < 0) throw new Error('the battle did not end in 1500 s');
  // the host stands still; one more full round of parts goes out, then the friend's page settles for three seconds
  for (let i = 0; i < maxParts + 1; i++) { H('sendSnap()'); hub.flush(); }
  for (let i = 0; i < 90; i++) { clock.t += 1000 / 30; G(guestFrame); }

  const state = `JSON.stringify({ w: winner, over, t: Math.round(time * 10), lost: stats.lost, u: regs.map(r => [r.id, r.n, r.alive ? 1 : 0, r.flee ? 1 : 0, r.broken ? 1 : 0, Math.round(r.morale), r.x, r.y]) })`;
  const hs = JSON.parse(H(state)), gs = JSON.parse(G(state));
  const diffs = [];
  if (hs.w !== gs.w || !gs.over) diffs.push(`winner ${hs.w} / ${gs.w}`);
  if (hs.t !== gs.t) diffs.push(`time ${hs.t} / ${gs.t}`);
  if (JSON.stringify(hs.lost) !== JSON.stringify(gs.lost)) diffs.push('losses differ');
  let maxDist = 0;
  hs.u.forEach((h, i) => {
    const g = gs.u[i];
    if (!g || g[0] !== h[0]) { diffs.push('unit ' + h[0] + ' missing'); return; }
    for (const [k, name] of [[1, 'men'], [2, 'alive'], [3, 'fleeing'], [4, 'broken'], [5, 'morale']]) if (h[k] !== g[k]) diffs.push(`unit ${h[0]} ${name} ${h[k]} / ${g[k]}`);
    if (h[2]) { const d = Math.hypot(h[6] - g[6], h[7] - g[7]); if (d > maxDist) maxDist = d; if (d > 1) diffs.push(`unit ${h[0]} is ${d.toFixed(1)} from its place`); }
  });

  const st = hub.stats(ID(0));
  const R = {
    units, armies: 8, seconds: Math.round(hs.t / 10), snapshots: snaps,
    t14: { maxPresenceBytes: st.maxBytes, maxPatchBytes: st.maxPatch, startBytes, refused: st.refused, maxParts,
      roundSeconds: +Math.max(...rounds).toFixed(3), roundMedian: +median(rounds).toFixed(3), partsPerSecond: +(snaps / (frames / 30)).toFixed(2),
      snapshotsWithParts: [1, 2, 3, 4].map(n => partCounts.filter(p => p === n).length) },
    t15: { differences: diffs.length, first: diffs.slice(0, 5), maxDistance: +maxDist.toFixed(2) },
    pause,
    lag: { samples: lag.length, median: +median(lag).toFixed(1), p95: +pct(lag, 0.95).toFixed(1), max: +Math.max(0, ...lag).toFixed(1) },
  };
  R.t14.pass = units === 72 && st.refused === 0 && st.maxBytes <= 4096 && R.t14.roundSeconds <= 0.3 + 1e-9;
  R.t15.pass = diffs.length === 0;
  pause.pass = pause.asked && pause.friendPaused === 1 && /^Paused by /.test(pause.friendText) && pause.hostTimeStill && pause.friendStill && pause.resumed;
  R.t14.pass = R.t14.pass && pause.pass;
  return R;
}

export function printT145(R) {
  console.log(`T1.4 snapshots, ${R.units} units, 8 armies, a battle of ${R.seconds} s (${R.snapshots} snapshot parts sent): ${R.t14.pass ? 'PASS' : 'FAIL'}`);
  console.log(`  largest presence the host wrote: ${R.t14.maxPresenceBytes} bytes (limit 4096), refused writes: ${R.t14.refused}; while it carried the start: ${R.t14.startBytes} bytes`);
  console.log(`  parts in a round: at most ${R.t14.maxParts}; at 30 frames a second the host sends ${R.t14.partsPerSecond} parts a second, so a unit's news is renewed every ${R.t14.roundMedian} s, at most ${R.t14.roundSeconds} s (target 0.3 s)`);
  const P = R.pause;
  console.log(`  a 3-second pause at ${Math.round(P.t0 || 0)} s: the friend's page paused ${P.friendPaused ? 'yes' : 'no'} ("${P.friendText}"), host's battle time still ${P.hostTimeStill ? 'yes' : 'no'}, friend's units still ${P.friendStill ? 'yes' : 'no'}, resumed ${P.resumed ? 'yes' : 'no'}: ${P.pass ? 'PASS' : 'FAIL'}`);
  console.log(`T1.5 a friend's page with nothing lost: ${R.t15.differences} differences from the host at the end, units at most ${R.t15.maxDistance} from their place: ${R.t15.pass ? 'PASS' : 'FAIL'}`);
  for (const d of R.t15.first) console.log('    ' + d);
  console.log(`  for Phase 3 (weak point W3): on a perfect connection a moving unit is drawn ${R.lag.median} map units behind on average (median), ${R.lag.p95} for 1 in 20, ${R.lag.max} at worst (${R.lag.samples} samples)`);
}

if (process.argv[1] && process.argv[1].endsWith('t1-4-5-online.mjs')) { const R = await runT145(); printT145(R); process.exit(R.t14.pass && R.t15.pass ? 0 : 1); }
