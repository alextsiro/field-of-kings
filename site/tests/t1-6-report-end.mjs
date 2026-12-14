// T1.6 (issue 38): the battle report's length is the same on a friend's page as on the host's, also when the host's
// battle ends just under a whole second (for example at 49.99 s, which a friend once showed as 0:50 against the host's 0:49).
// Two real game pages run in this process, a host and one friend, joined by the in-memory room of lib/room.mjs, in a
// 1 v 1 team battle. The pages are driven through the game's own step() (what frame() runs, without the drawing). After
// a few seconds of battle the host's clock is set so that the next step ends at 49.99 s, and the whole second army is made
// to flee, so the game's own checkEnd ends the battle in that step. Then each page's battle report (renderReport) is
// compared: the length under the chart must be the same, and so must the report's text apart from "(you)" and "(your team)".
import { load, mulberry32, GAME } from './lib/load.mjs';
import { HARNESS } from './lib/harness.mjs';
import { makeHub } from './lib/room.mjs';

const tick = () => new Promise(r => setImmediate(r));
const ID = i => '0f8fad5b-d9cb-469f-a165-70867728950' + i;

// the report as renderReport writes it, caught from the page's #endReport
const REPORT = `(() => { const get = document.getElementById, el = {}; document.getElementById = () => el;
  try { renderReport(); } finally { document.getElementById = get; } return el.innerHTML || ''; })()`;
const lengthOf = html => (/text-anchor="end">(\d+:\d\d)<\/text>/.exec(html) || [])[1] || '';
// the report's words and numbers, as a reader sees them (T4.6 compares innerText the same way); the chart's
// points are left out, as the friend's 5-second samples fall on its own tenths of a second
const plain = html => html.replace(/<[^>]*>/g, ' ').replace(/ \((you|your team)\)/g, '').replace(/\s+/g, ' ').trim();

// a 1 v 1 team battle between a host's page and a friend's that the host's page ends at endAt seconds; the pages run on
// for three seconds after it, so the friend has the end and the last snapshots (T1.6 and T1.7 use it)
// each(i, H, G), if given, runs after each of those 90 frames (T1.7 shows the end screens 1.5 s after each page's end)
export async function endedBattle({ seed = 3838, endAt = 49.99, nation = 'macedon', each = null } = {}) {
  const hub = makeHub();
  const clock = { t: 0 };
  const page = async peer => {
    const room = hub.join(peer);
    const E = load(GAME, { extra: HARNESS, claude: { use: async () => room }, now: () => clock.t });
    await tick(); await tick();
    if (!E('!!net.room')) throw new Error('the page did not take the room');
    return E;
  };
  Math.random = mulberry32(seed);
  const H = await page(ID(0)), G = await page(ID(1));
  H(`(() => {
    KIND = 'team'; rules = { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 1 };
    LINEUP = { kind: 'team', map: 'plain', sw: 0, sl: __slots(${JSON.stringify([nation, nation])}, [0, 1], [['h', 0], ['p', ${JSON.stringify(ID(1))}]]) };
    Object.assign(net, { v2: true, state: 'setup', role: 'host', ph: 'muster', code: 'TEST', round: 1, wantRe: false, startPending: false, startData: null, parts: null });
    net.seen = new Map(); net.oSeen = new Map(); net.abSeen = new Map();
    const armies = buildArmies(LINEUP, 0);
    launchN(armies, armies.map(a => defaultSpec(a)));
    humanArmies = () => [];
  })()`);
  G(`(() => {
    Object.assign(net, { v2: true, state: 'setup', role: 'guest', code: 'TEST', foe: ${JSON.stringify(ID(0))}, slot: 1, lastSnap: 0, orderSeq: 0, round: 0, startedRound: 0, wantRe: false, abReq: 0, readyArmy: null });
    net.orders = new Map();
    setPresence({ g: guestNG(), snap: null });
  })()`);
  hub.flush(); hub.flush(); hub.flush();
  if (G('net.state') !== 'playing' || G('mode') !== 'guest') throw new Error('the friend did not start the battle: ' + G('net.state'));

  const frame = () => { clock.t += 1000 / 30; H('step(1 / 30)'); hub.flush(); G('step(1 / 30)'); };
  let frames = 0;
  while (!(H('countdown') === 0 && H('time') >= 5) && frames < 30 * 30) { frame(); frames++; }
  if (H('over')) throw new Error('the battle ended before the test could end it');
  // the next step of 1/30 s ends the battle at endAt: the second army flees, so checkEnd finds one team left
  H(`(() => { time = ${endAt} - 1 / 30; for (const r of regs) if (r.team === 1 && r.alive) r.flee = true; })()`);
  frame();
  const hostEnd = H('time'), over = H('over') && H('histFinal');
  // the pages run on for three seconds, so the friend hears of the end and gets the last snapshots
  for (let i = 0; i < 90; i++) { frame(); if (each) each(i, H, G); }
  for (let i = 0; i < 4; i++) { H('sendSnap()'); hub.flush(); }
  G('step(1 / 30)');
  return { H, G, hub, hostEnd, over };
}

export async function runT16(opts = {}) {
  const { H, G, hub, hostEnd, over } = await endedBattle(opts);
  const hr = H(REPORT), gr = G(REPORT);
  const R = {
    hostEnd: +hostEnd.toFixed(4), over, friendOver: G('over'),
    hostLength: lengthOf(hr), friendLength: lengthOf(gr),
    hostLastSample: H('hist.t[hist.t.length - 1]'), friendLastSample: G('hist.t[hist.t.length - 1]'),
    sameReport: plain(hr) === plain(gr), reportChars: hr.length,
    maxPresenceBytes: hub.stats(ID(0)).maxBytes, refused: hub.stats(ID(0)).refused,
  };
  R.pass = R.over && R.friendOver && !!R.hostLength && R.hostLength === R.friendLength && R.hostLastSample === R.friendLastSample
    && R.sameReport && R.maxPresenceBytes <= 4096 && R.refused === 0;
  return R;
}

export function printT16(R) {
  console.log(`T1.6 the battle report's length on a friend's page, the host's battle ending at ${R.hostEnd} s: ${R.pass ? 'PASS' : 'FAIL'}`);
  console.log(`  host's report ${R.hostLength || '(none)'} (last sample ${R.hostLastSample} s), friend's report ${R.friendLength || '(none)'} (last sample ${R.friendLastSample} s); ended on both pages: ${R.over && R.friendOver ? 'yes' : 'no'}`);
  console.log(`  report text the same apart from "(you)": ${R.sameReport ? 'yes' : 'no'} (${R.reportChars} characters); host's largest presence ${R.maxPresenceBytes} bytes (limit 4096), refused ${R.refused}`);
}
