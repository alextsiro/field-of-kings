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
// Options for every maker (applied to every job):
//   --nations rome,qin       only these nations (rr: pairs among them; mixed and ffa: draw from them)
//   --vs rome                rr only: only pairs that include this nation (screening one nation against the other seven)
//   --maps plain,river       only these fields
//   --nk '{"4":{"rome":1}}'  NK values for these battles; --force 'rome=3-1-1-3-1,qin=3-2-1-1-2' forced compositions
//   --preset-n '{"6":{"rome":{"Historical":{"hastati":3,"principes":1,"triarii":1,"velites":3,"equites":1}}}}'
//   --x 1 extras bits (default 1, abilities on), --obj (objectives on), --clock 12, --max 1200 (longest battle, s), --full
//   --ai                     every army deploys as a computer army of the game (D6, issue 21: random formation and stratagem)
import { NATIONS, TEAM_MAPS, args, seedOf, writeLines } from './lib.mjs';
import { mulberry32 } from '../lib/load.mjs';

const a = args();
const what = a._[0];
const seed = Number(a.seed || 1);
const list = (v, all) => v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : all;
const nations = list(a.nations, NATIONS);
for (const f of nations) if (!NATIONS.includes(f)) throw new Error('unknown nation ' + f);
const maps = list(a.maps, what === 'ffa' ? ['crossroads'] : TEAM_MAPS);

const common = {};
if (a.nk) common.nk = JSON.parse(a.nk);
if (a['preset-n']) common.presetN = JSON.parse(a['preset-n']);
if (a.force) common.force = Object.fromEntries(String(a.force).split(',').map(s => s.split('=').map(t => t.trim())));
if (a.x != null) common.x = Number(a.x);
if (a.obj) { common.obj = true; common.clock = Number(a.clock || 12); }
if (a.max) common.max = Number(a.max);
if (a.full) common.full = true;
if (a.ai) common.ai = true;

const jobs = [];
const add = job => jobs.push({ ...job, ...common, seed: seedOf(seed, jobs.length) });

if (what === 'rr') {
  const size = Number(a.size || 2);
  if (![2, 3, 4].includes(size)) throw new Error('--size 2, 3 or 4');
  const rounds = Number(a.rounds || { 2: 20, 3: 15, 4: 12 }[size]);
  const pairs = [];
  for (const f of nations) for (const g of nations) if (f !== g && (!a.vs || f === a.vs || g === a.vs)) pairs.push([f, g]);
  const teams = [...Array(size).fill(0), ...Array(size).fill(1)];
  for (let r = 0; r < rounds; r++) pairs.forEach(([f, g], p) =>
    add({ kind: 'team', map: maps[(p + r) % maps.length], facs: [...Array(size).fill(f), ...Array(size).fill(g)], teams }));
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
  console.error('usage: node tests/balance/make.mjs rr|mixed|ffa [options] --out jobs.jsonl  (see the top of this file)');
  process.exit(2);
}
writeLines(a.out, jobs);
if (a.out && a.out !== '-') console.error(`${jobs.length} jobs -> ${a.out}`);
