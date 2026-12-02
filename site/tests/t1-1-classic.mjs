// T1.1: Classic in index.html must still play exactly as the frozen classic.html.
// Six seeded battles (computer v computer and player v computer, three fields, six nation pairs, one at General and one at
// Captain) run in both files; length, winner, losses, number of units and a hash of every unit's final position must match.
import { load, mulberry32, GAME, CLASSIC } from './lib/load.mjs';

const B = [
  { m: 'cvc', fm: 'macedon', fp: 'persia', map: 'plain', lvl: 'major', seed: 11 },
  { m: 'cvc', fm: 'athens', fp: 'sparta', map: 'river', lvl: 'major', seed: 22 },
  { m: 'cvc', fm: 'india', fp: 'qin', map: 'hills', lvl: 'major', seed: 33 },
  { m: 'pvc', fm: 'rome', fp: 'vikings', map: 'plain', lvl: 'major', seed: 44 },
  { m: 'pvc', fm: 'persia', fp: 'athens', map: 'river', lvl: 'general', seed: 55 },
  { m: 'cvc', fm: 'vikings', fp: 'macedon', map: 'hills', lvl: 'captain', seed: 66 },
];

function run(file, isNew) {
  const E = load(file, { extra: 'showEnd = () => {}; banner = () => {};' });
  return B.map(b => {
    Math.random = mulberry32(b.seed);
    return E(`(() => {
      ${isNew ? "KIND = 'classic'; rules = { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0 };" : ''}
      level = '${b.lvl}'; setFactions('${b.fm}', '${b.fp}'); setMap('${b.map}');
      startBattle('solo', { mac: defaultSpec('mac', '${b.fm}'), per: defaultSpec('per', '${b.fp}') }, 'mac'); paused = true;
      if ('${b.m}' === 'cvc') { ${isNew ? 'humanArmies = () => [];' : 'humanSides = () => [];'} mode = 'none'; for (const r of regs) r.morale = r.t.morale; }
      while (!over && time < 900) update(1 / 30);
      let h = 0; for (const g of regs) h = (h * 31 + Math.round(g.x * 10) * 7 + Math.round(g.y * 10)) % 1000000007;
      const w = ${isNew ? "winner === -1 ? 'draw' : winner === 0 ? 'mac' : winner === 1 ? 'per' : String(winner)" : 'String(winner)'};
      const lost = ${isNew ? '[stats.lost[0], stats.lost[1]]' : '[stats.macLost, stats.perLost]'};
      ${isNew ? 'humanArmies = function () { return ARMIES.filter(A => A.owner === "local").map(A => A.id); };' : 'humanSides = function () { return [mySide]; };'}
      mode = 'solo';
      return JSON.stringify({ t: +time.toFixed(4), w, lost, h, n: regs.length, f: FAC.mac + '-' + FAC.per });
    })()`);
  });
}

export function runT11() {
  const a = run(GAME, true), c = run(CLASSIC, false);
  const rows = B.map((b, i) => ({ battle: `${b.m} ${b.fm} v ${b.fp}, ${b.map}, ${b.lvl}`, same: a[i] === c[i], index: JSON.parse(a[i]), classic: JSON.parse(c[i]) }));
  return { pass: rows.every(r => r.same), matched: rows.filter(r => r.same).length, rows };
}

export function printT11(R) {
  console.log(`T1.1 Classic matches classic.html: ${R.matched}/6 battles identical  ${R.pass ? 'PASS' : 'FAIL'}`);
  for (const r of R.rows) {
    console.log(`  ${r.same ? 'same' : 'DIFF'}  ${r.battle}: ${r.index.t} s, winner ${r.index.w}, lost ${r.index.lost.join(' / ')}, ${r.index.n} units`);
    if (!r.same) console.log('        classic.html: ' + JSON.stringify(r.classic));
  }
}

if (process.argv[1] && process.argv[1].endsWith('t1-1-classic.mjs')) { const R = runT11(); printT11(R); process.exit(R.pass ? 0 : 1); }
