// T1.7 (issue 44): the end screen's "Battle time" is the same on a friend's page as on the host's, also when the host's
// shown time falls just under a whole second (x.95 s or later). Before the fix each page's end screen read its own clock
// 1.5 s after the end: the host's battle runs on at half speed after the end, so it showed the end time plus 0.75 s
// (0:50 for a battle that ended at 49.95 s, whose report says 0:49), and a friend's clock comes from the snapshots
// rounded to tenths, so a battle ending at 49.24 s showed 0:49 on the host's page (49.99 s) and 0:50 on the friend's.
// The battle is T1.6's (endedBattle: a host's page and a friend's in this process, 1 v 1, ended by the game's own checkEnd
// at the time asked for). Each page then runs showEnd as its own timer would, 1.5 s (45 frames) after that page saw the
// end (timers are stubbed in these tests), and the end screen's #endStats text is caught and compared with the other page's and with the report.
// The test pages' harness turns showEnd off, so the game file's own showEnd is taken from the file and run in the page.
import fs from 'node:fs';
import { GAME } from './lib/load.mjs';
import { endedBattle } from './t1-6-report-end.mjs';

const SHOW_END = (/\nfunction showEnd\([\s\S]*?\n\}\r?\n/.exec(fs.readFileSync(GAME, 'utf8')) || [''])[0].trim();
if (!SHOW_END) throw new Error('showEnd was not found in the game file');
// showEnd as the end's timer calls it, with #endStats caught; the other elements stay the loader's stubs
const END = `(() => { const get = document.getElementById, el = {}; document.getElementById = id => id === 'endStats' ? el : get(id);
  try { (${SHOW_END})(winner === myTeam()); } finally { document.getElementById = get; } return el.textContent || ''; })()`;
const REPORT = `(() => { const get = document.getElementById, el = {}; document.getElementById = () => el;
  try { renderReport(); } finally { document.getElementById = get; } return el.innerHTML || ''; })()`;
const timeOf = text => (/Battle time (\d+:\d\d)/.exec(text) || [])[1] || '';
const lengthOf = html => (/text-anchor="end">(\d+:\d\d)<\/text>/.exec(html) || [])[1] || '';
const fmt = t => Math.floor(t / 60) + ':' + String(Math.floor(t) % 60).padStart(2, '0');

export async function runT17({ ends = [49.95, 49.99, 49.24, 47.5] } = {}) {
  const runs = [];
  for (const endAt of ends) {
    let hostText = '', friendText = '', friendSaw = -1;
    const each = (i, H, G) => {
      if (friendSaw < 0 && G('over')) friendSaw = i;
      if (i === 44) hostText = H(END);
      if (friendSaw >= 0 && i === friendSaw + 44) friendText = G(END);
    };
    const { H, G, hostEnd, over } = await endedBattle({ endAt, each });
    const hostTime = timeOf(hostText), friendTime = timeOf(friendText);
    const run = {
      endAt, hostEnd: +hostEnd.toFixed(4), over: over && G('over'), expected: fmt(hostEnd),
      hostTime, friendTime, hostReport: lengthOf(H(REPORT)), friendReport: lengthOf(G(REPORT)),
    };
    run.pass = run.over && !!hostTime && hostTime === friendTime && hostTime === run.expected
      && run.hostReport === hostTime && run.friendReport === friendTime;
    runs.push(run);
  }
  return { runs, pass: runs.every(r => r.pass) };
}

export function printT17(R) {
  console.log(`T1.7 the end screen's battle time on a friend's page: ${R.pass ? 'PASS' : 'FAIL'}`);
  for (const r of R.runs)
    console.log(`  host's battle ending at ${r.hostEnd} s: host's end screen ${r.hostTime || '(none)'}, friend's ${r.friendTime || '(none)'} (expected ${r.expected}); reports ${r.hostReport} / ${r.friendReport}${r.pass ? '' : '  FAIL'}`);
}
