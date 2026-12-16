// Job-list makers for the balance runs. Each writes one job per line (to --out, or the screen).
//   node tests/balance/make.mjs rr --size 2 [--rounds 20] [--seed 1] --out rr2.jsonl
//       round-robin of same-nation teams: every ordered pair of different nations (the first team in the south, so every
//       pair is played both ways), --size armies a side (2, 3 or 4), --rounds battles per ordered pair, the three team
//       fields in turn. Defaults give the December counts: 2 v 2 20 rounds = 1,120 battles, 3 v 3 15 = 840, 4 v 4 12 = 672.
//   node tests/balance/make.mjs mixed --size 2 [--count 400] [--seed 1] --out mixed2.jsonl
//       random mixed-nation team battles: every army's nation drawn at random, fields drawn at random.
//   node tests/balance/make.mjs ffa --armies 6 [--nation macedon] [--rounds 5] [--seed 1] --out ffa6.jsonl
//       all against all on Crossroads with identical armies: one battle for every turn of the start circle (sw 0..n-1)
//       in every round, so each army starts once from each place. --nation all: one set for each of the eight nations.
//   node tests/balance/make.mjs rr --size 3 --against 2 [--rounds 1] --out uneven32.jsonl          (issue 24)
//       uneven teams: as rr, but the second team has --against armies; the ends swap every other battle (sw), so the
//       smaller team starts south as often as north. sum.mjs prints the smaller team's win rate.
//   node tests/balance/make.mjs bots --size 2 --level general [--rounds 1] --out bots.jsonl          (issue 24)
//       Friends vs computer: --size unhandicapped 'peer' armies of one nation (the friends, team 0) against as many
//       computer armies ('ai' at --level, with its budget factor) of another; every ordered pair of different nations
//       (plus --same: also each nation against itself), the three team fields in turn.
//   node tests/balance/make.mjs classic --maps woods [--rounds 2] [--level major] [--seed 1] --out cw.jsonl  (issue 126)
//       Classic round-robin: every ordered pair of different nations, south against north, computer both sides at
//       --level (both with its handicaps), Historical picks as the menu's solo battle, extras off unless --x.
//   node tests/balance/make.mjs ffamix --armies 4 [--count 120] [--seed 1] --out ffamix4.jsonl       (issue 24)
//       all against all by nation: every battle draws --armies different nations at random (a balanced design: each
//       nation appears equally often, at every start place in turn), on Crossroads.
// Options for every maker (applied to every job):
//   --nations rome,qin       only these nations (rr: pairs among them; mixed and ffa: draw from them)
//   --vs rome                rr only: only pairs that include this nation (screening one nation against the other seven)
//   --maps plain,river       only these fields
//   --nk '{"4":{"rome":1}}'  NK values for these battles; --force 'rome=3-1-1-3-1,qin=3-2-1-1-2' forced compositions
//   --preset-n '{"6":{"rome":{"Historical":{"hastati":3,"principes":1,"triarii":1,"velites":3,"equites":1}}}}'
//   --x 1 extras bits (default 1, abilities on), --obj (objectives on), --clock 12, --max 1200 (longest battle, s), --full
import { NATIONS, TEAM_MAPS, args, seedOf, writeLines } from './lib.mjs';
import { mulberry32 } from '../lib/load.mjs';

const a = args();
const what = a._[0];
const seed = Number(a.seed || 1);
const list = (v, all) => v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : all;
const nations = list(a.nations, NATIONS);
for (const f of nations) if (!NATIONS.includes(f)) throw new Error('unknown nation ' + f);
const maps = list(a.maps, what === 'ffa' || what === 'ffamix' ? ['crossroads'] : TEAM_MAPS);

const common = {};
if (a.nk) common.nk = JSON.parse(a.nk);
if (a['preset-n']) common.presetN = JSON.parse(a['preset-n']);
if (a.force) common.force = Object.fromEntries(String(a.force).split(',').map(s => s.split('=').map(t => t.trim())));
if (a.x != null) common.x = Number(a.x);
if (a.obj) { common.obj = true; common.clock = Number(a.clock || 12); }
if (a.max) common.max = Number(a.max);
if (a.full) common.full = true;

const jobs = [];
const add = job => jobs.push({ ...job, ...common, seed: seedOf(seed, jobs.length) });

if (what === 'rr' && a.against != null) {
  // uneven teams (issue 24): team 0 has --size armies, team 1 --against; ends swapped every other battle
  const size = Number(a.size || 2), vs = Number(a.against);
  if (!(size >= 1 && vs >= 1 && size + vs <= 8 && size !== vs)) throw new Error('--size and --against: 1 to 7 armies a side, 8 at most in all, not equal');
  const rounds = Number(a.rounds || 1);
  const pairs = [];
  for (const f of nations) for (const g of nations) if (f !== g && (!a.vs || f === a.vs || g === a.vs)) pairs.push([f, g]);
  const teams = [...Array(size).fill(0), ...Array(vs).fill(1)];
  for (let r = 0; r < rounds; r++) pairs.forEach(([f, g], p) =>
    add({ kind: 'team', map: maps[(p + r) % maps.length], facs: [...Array(size).fill(f), ...Array(vs).fill(g)], teams, sw: (p + r) % 2 }));
} else if (what === 'rr') {
  const size = Number(a.size || 2);
  if (![2, 3, 4].includes(size)) throw new Error('--size 2, 3 or 4');
  const rounds = Number(a.rounds || { 2: 20, 3: 15, 4: 12 }[size]);
  const pairs = [];
  for (const f of nations) for (const g of nations) if (f !== g && (!a.vs || f === a.vs || g === a.vs)) pairs.push([f, g]);
  const teams = [...Array(size).fill(0), ...Array(size).fill(1)];
  for (let r = 0; r < rounds; r++) pairs.forEach(([f, g], p) =>
    add({ kind: 'team', map: maps[(p + r) % maps.length], facs: [...Array(size).fill(f), ...Array(size).fill(g)], teams }));
} else if (what === 'classic') {
  // Classic round-robin (issue 126): every ordered pair of different nations (the first in the south), --rounds times,
  // the fields of --maps in turn (default the three Classic fields; --maps woods for Woods); computer both sides at --level
  const rounds = Number(a.rounds || 2), lvl = String(a.level || 'major');
  if (!['captain', 'major', 'general'].includes(lvl)) throw new Error('--level captain, major or general');
  const pairs = [];
  for (const f of nations) for (const g of nations) if (f !== g && (!a.vs || f === a.vs || g === a.vs)) pairs.push([f, g]);
  for (let r = 0; r < rounds; r++) pairs.forEach(([f, g], p) =>
    add({ kind: 'classic', map: maps[(p + r) % maps.length], facs: [f, g], teams: [0, 1], lvl }));
} else if (what === 'bots') {
  // Friends vs computer (issue 24): team 0 the friends ('peer'), team 1 the computer at --level
  const size = Number(a.size || 2), lvl = String(a.level || 'major'), rounds = Number(a.rounds || 1);
  if (!(size >= 1 && size <= 4)) throw new Error('--size 1 to 4');
  if (!['captain', 'major', 'general'].includes(lvl)) throw new Error('--level captain, major or general');
  const pairs = [];
  for (const f of nations) for (const g of nations) if ((f !== g || a.same) && (!a.vs || f === a.vs || g === a.vs)) pairs.push([f, g]);
  const teams = [...Array(size).fill(0), ...Array(size).fill(1)];
  for (let r = 0; r < rounds; r++) pairs.forEach(([f, g], p) =>
    add({ kind: 'bots', map: maps[(p + r) % maps.length], facs: [...Array(size).fill(f), ...Array(size).fill(g)], teams, lvl }));
} else if (what === 'ffamix') {
  // all against all by nation (issue 24): each block of battles is a random order of the nations, cut into battles of
  // --armies; every battle gets the next turn of the start circle
  const n = Number(a.armies || 4), count = Number(a.count || 120), R = mulberry32(seed ^ 0x2c1b3c6d);
  if (!(n >= 3 && n <= 8) || n > nations.length) throw new Error('--armies 3 to 8, at most the number of nations');
  let bag = [];
  for (let k = 0; k < count; k++) {
    if (bag.length < n) {
      const fresh = [...nations];
      for (let i = fresh.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [fresh[i], fresh[j]] = [fresh[j], fresh[i]]; }
      // keep a battle's nations different: put back the leftovers first, then fresh ones not already among them
      bag = [...bag, ...fresh.filter(f => !bag.includes(f)), ...fresh.filter(f => bag.includes(f))];
    }
    add({ kind: 'ffa', map: maps[k % maps.length], facs: bag.splice(0, n), sw: k % n });
  }
} else if (what === 'mixed') {
  const size = Number(a.size || 2), count = Number(a.count || 400), R = mulberry32(seed ^ 0x5bd1e995);
  const pick = arr => arr[Math.floor(R() * arr.length)];
  const teams = [...Array(size).fill(0), ...Array(size).fill(1)];
  for (let k = 0; k < count; k++) add({ kind: 'team', map: pick(maps), facs: teams.map(() => pick(nations)), teams });
} else if (what === 'ffa') {
  const n = Number(a.armies || 6), rounds = Number(a.rounds || 5);
  if (!(n >= 3 && n <= 8)) throw new Error('--armies 3 to 8');
  const which = a.nation === 'all' ? nations : [a.nation || 'macedon'];
  for (const f of which) for (let r = 0; r < rounds; r++) for (let sw = 0; sw < n; sw++)
    add({ kind: 'ffa', map: maps[r % maps.length], facs: Array(n).fill(f), sw });
} else {
  console.error('usage: node tests/balance/make.mjs rr|mixed|ffa|bots|ffamix|classic [options] --out jobs.jsonl  (see the top of this file)');
  process.exit(2);
}
writeLines(a.out, jobs);
if (a.out && a.out !== '-') console.error(`${jobs.length} jobs -> ${a.out}`);
