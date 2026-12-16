// Unit tests for the game's pure helpers (issue 4): the functions that compute a result without a battle running.
// Rules, army building, specs, the field and the flood, names and texts, lineups. Every page of an online battle must
// get the same answers from these, so each check states the exact result it expects.
//   node tests/unit-game.mjs          (npm run test:unit; a few seconds)
// The game's script runs in Node through tests/lib/load.mjs; nothing is added to the game file.
import assert from 'node:assert/strict';
import { load } from './lib/load.mjs';

const t0 = Date.now();
const E = load();
const G = new Proxy({}, { get: (_, k) => E(k) });   // G.name: the game's own variable or function of that name
const set = (name, value) => { globalThis.__unitV = value; E(`${name} = globalThis.__unitV`); };   // assign one of the game's let variables

let passed = 0, failed = 0;
const groups = [];
function group(name, fn) {
  const before = { passed, failed };
  try { fn(); } catch (e) { failed++; console.log(`  FAILED ${name}: threw ${e.stack.split('\n').slice(0, 3).join(' | ')}`); }
  groups.push([name, passed - before.passed, failed - before.failed]);
}
function check(what, fn) {
  try { fn(); passed++; } catch (e) { failed++; console.log(`  FAILED ${what}: ${String(e.message).split('\n').slice(0, 6).join(' ')}`); }
}
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

const { FACTIONS, ROSTER, PRESETS, PRESET_N, LEVELS, HEROES, HANDICAPS, CLOCKS, STRATAGEMS, FORMATIONS, MAPS, FLOODS, T } = G;
const NATIONS = Object.keys(FACTIONS);
const UNEVEN_87 = { 4: 0.05, 6: 0.05, 8: 0.12 };   // issue 87: the values chosen by the seeded round-robins (site/tests/RESULTS.md)
const cost = (fac, c) => ROSTER[fac].reduce((t, e) => t + e.cost * (c[e.type] || 0), 0);
const units = (fac, c) => ROSTER[fac].reduce((t, e) => t + (c[e.type] || 0), 0);
const full = (fac, c) => Object.fromEntries(ROSTER[fac].map(e => [e.type, c[e.type] || 0]));
const W = () => G.WORLD.w, H = () => G.WORLD.h;
// issue 24: every n-th army of a nation within a team of seven or eight armies plays at NKH's value instead of NK's
const halfK = (L, A, B) => { const h = G.NKH[B.faction]; return L.kind !== 'ffa' && A.length > 6 && h && A.filter(C => C.team === B.team && C.faction === B.faction && C.id <= B.id).length % h[1] === 0
  ? h[0] / G.nkOf(B.faction, A.length) : 1; };

// a lineup of eight places: on = [[k, team, fac, lvl?], ...] for the first places, the rest closed
function lineup(kind, on, map = 'plain', sw = 0) {
  const sl = Array.from({ length: 8 }, (_, i) => ({ k: 'x', team: i < 4 ? 0 : 1, fac: 'macedon', lvl: 'major', hc: 100, peer: 0 }));
  on.forEach(([i, k, team, fac, lvl, hc], j) => Object.assign(sl[i], { k, team, fac, lvl: lvl || 'major', hc: hc || 100, peer: k === 'p' ? 'peer' + j : 0 }));
  return { kind, map, sl, sw };
}
// a team lineup of a v b armies (places 0.. south, 4.. north), all of nation fac (or facs by army)
function teams(a, b, facs, kind = 'team', lvl = 'major') {
  const f = i => Array.isArray(facs) ? facs[i % facs.length] : facs, on = [];
  for (let i = 0; i < a; i++) on.push([i, i === 0 ? 'h' : 'a', 0, f(on.length)]);
  for (let i = 0; i < b; i++) on.push([4 + i, 'a', 1, f(on.length), lvl]);
  return lineup(kind, on);
}
const ffa = (n, facs) => lineup('ffa', Array.from({ length: n }, (_, i) => [i, i === 0 ? 'h' : 'a', i, Array.isArray(facs) ? facs[i % facs.length] : facs]), 'crossroads');

// ---------------------------------------------------------------- rules
group('rules', () => {
  check('packRules/cleanRules round trip: every extras bit, flood speed, clock and handicap', () => {
    let n = 0;
    for (let x = 0; x < 8; x++) for (let fl = 0; fl < 4; fl++) for (const obj of [false, true]) for (const clock of CLOCKS)
      for (const hm of HANDICAPS) for (const hp of HANDICAPS) {
        const ru = { obj, clock, hc: { mac: hm, per: hp }, x, fl };
        set('rules', ru);
        const back = G.cleanRules(JSON.parse(JSON.stringify(G.packRules())));
        assert.deepEqual(back, ru); n++;
      }
    assert.equal(n, 8 * 4 * 2 * 3 * 3 * 3);
  });
  check('packRules: a missing flood travels as 0', () => {
    set('rules', { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0 });
    assert.deepEqual(G.packRules(), { o: 0, c: 12, h: [100, 100], x: 0, f: 0 });
  });
  check('cleanRules: rubbish from another page falls back to the defaults', () => {
    const dflt = { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0, fl: 0 };
    assert.deepEqual(G.cleanRules(null), dflt);
    assert.deepEqual(G.cleanRules(undefined), dflt);
    assert.deepEqual(G.cleanRules({ o: 0, c: 10, h: [50, 'x'], x: 15, f: 4 }), { ...dflt, x: 7 });
    assert.deepEqual(G.cleanRules({ o: 'yes', c: '16', h: ['90', 80], x: '3', f: '2' }), { obj: true, clock: 16, hc: { mac: 90, per: 80 }, x: 3, fl: 2 });
    assert.deepEqual(G.cleanRules({ h: 'no', x: -1, f: -2 }), { ...dflt, x: 7 });
  });
  check('rulesFor: the handicaps follow the player to either position, Classic extras and flood', () => {
    Object.assign(G.pref, { obj: true, clock: 16, hcMe: 90, hcFoe: 80, xc: 6, xn: 1, fl: 3 });
    G.rulesFor('mac');
    assert.deepEqual(G.rules, { obj: true, clock: 16, hc: { mac: 90, per: 80 }, x: 6, fl: 3 });
    G.rulesFor('per');
    assert.deepEqual(G.rules, { obj: true, clock: 16, hc: { per: 90, mac: 80 }, x: 6, fl: 3 });
  });
  check('rulesN: no Classic handicaps, the new modes\' extras', () => {
    Object.assign(G.pref, { obj: true, objN: false, clock: 8, hcMe: 80, hcFoe: 90, xc: 0, xn: 5, fl: 1 });
    G.rulesN();
    assert.deepEqual(G.rules, { obj: false, clock: 8, hc: { mac: 100, per: 100 }, x: 5, fl: 1 });
    Object.assign(G.pref, { obj: false, objN: true, clock: 12, hcMe: 100, hcFoe: 100, xc: 0, xn: 1, fl: 0 });
  });
  check('budgetOf: Classic positions follow rules.hc, army objects their share and handicap', () => {
    set('rules', { obj: false, clock: 12, hc: { mac: 80, per: 90 }, x: 0, fl: 0 });
    assert.equal(G.budgetOf('mac', 'macedon'), 1120);
    assert.equal(G.budgetOf('per', 'persia'), 1080);
    assert.equal(G.budgetOf('per', 'athens'), 1530);
    assert.equal(G.budgetOf(undefined, 'rome'), 1650);
    for (const f of NATIONS) assert.equal(G.budgetOf(null, f), FACTIONS[f].budget);
    assert.equal(G.budgetOf({ bk: 0.5, hc: 90 }, 'athens'), 765);
    assert.equal(G.budgetOf({ bk: 0.41 * 1.13, hc: 100 }, 'persia'), Math.round(1200 * 0.41 * 1.13));
    set('rules', { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0, fl: 0 });
    assert.deepEqual(Object.fromEntries(NATIONS.map(f => [f, FACTIONS[f].budget])),
      { macedon: 1400, persia: 1200, athens: 1700, india: 1600, qin: 1500, sparta: 1600, rome: 1650, vikings: 1650 });
  });
});

// ---------------------------------------------------------------- armies
function checkArmies(L, me, label) {
  const A = G.buildArmies(L, me), on = L.sl.map((s, i) => ({ ...s, i })).filter(s => s.k !== 'x'), n = on.length;
  assert.equal(A.length, n, label + ': one army per open place');
  assert.equal(G.FS, n > 4 ? 1.5 : 1, label + ': field scale');
  assert.equal(W(), 3200 * G.FS); assert.equal(H(), 2000 * G.FS);
  const nb = n <= 2 ? 2 : n <= 4 ? 4 : n <= 6 ? 6 : 8;
  const size = t => A.filter(B => B.team === t).length, big = L.kind === 'ffa' ? 1 : Math.max(size(0), size(1));
  A.forEach((B, j) => {
    const s = on[j];
    assert.equal(B.id, j); assert.equal(B.slot, s.i); assert.equal(B.faction, s.fac);
    assert.equal(B.team, L.kind === 'ffa' ? j : s.team, label + ': team');
    assert.equal(B.owner, s.i === me ? 'local' : s.k === 'h' || s.k === 'p' ? 'peer' : 'ai', label + ': owner');
    assert.equal(B.nb, nb);
    const bud = L.kind === 'bots' && B.team === 1 ? LEVELS[B.level].bud : 1;
    const uk = L.kind === 'ffa' ? 1 : G.unevenK(n, big - size(B.team));   // issue 87: the smaller team's bonus
    close(B.bk, G.BK(n) * (L.kind === 'ffa' ? G.nkfOf : G.nkOf)(B.faction, n) * (L.kind === 'ffa' ? 1 : big / size(B.team)) * bud * uk * halfK(L, A, B), 1e-12);
    assert.ok(B.cap >= 1, label + ': cap at least 1');
    assert.ok(HEROES[B.hero], label + ': hero exists ' + B.hero);
    // zones inside the field, the front centre inside its own zone
    const Z = B.zone;
    if (Z.shape === 'circle') {
      assert.ok(Z.cx - Z.r >= 0 && Z.cx + Z.r <= W() && Z.cy - Z.r >= 0 && Z.cy + Z.r <= H(), label + ': circle inside the field');
      assert.ok(Math.hypot(B.ox - Z.cx, B.oy - Z.cy) <= Z.r, label + ': front centre inside its circle');
    } else {
      assert.ok(Z.x0 >= 0 && Z.x1 <= W() && Z.y0 >= 0 && Z.y1 <= H() && Z.x0 < Z.x1 && Z.y0 < Z.y1, label + ': rect inside the field');
      assert.ok(B.ox >= Z.x0 && B.ox <= Z.x1 && B.oy >= Z.y0 && B.oy <= Z.y1, label + ': front centre inside its rect');
    }
    assert.ok(B.pal && B.pal.inf, label + ': a palette');
    assert.deepEqual(B.fwd, G.dirOf(B.facing));
  });
  // caps: every army's units plus its commander share the 72
  assert.ok(A.reduce((t, B) => t + B.cap + 1, 0) <= G.MAX_UNITS, label + ': caps add up to at most 72');
  // equal shares: equal caps
  if (new Set(A.map(B => B.bk)).size === 1) assert.equal(new Set(A.map(B => B.cap)).size, 1, label + ': equal shares, equal caps');
  // kings and lieutenants
  if (L.kind === 'ffa') for (const B of A) assert.equal(B.hero, FACTIONS[B.faction].hero, label + ': every army its King');
  else for (const t of [0, 1]) A.filter(B => B.team === t).forEach((B, k) => {
    if (k === 0) assert.equal(B.hero, FACTIONS[B.faction].hero, label + ': first of the team has the King');
    else { assert.match(B.hero, new RegExp('^lt_' + B.faction + '_[0-2]$'), label + ': lieutenant'); assert.ok(HEROES[B.hero].lieutenant); }
  });
  // zones do not overlap
  for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
    const a = A[i].zone, b = A[j].zone;
    if (a.shape === 'circle') assert.ok(Math.hypot(a.cx - b.cx, a.cy - b.cy) >= a.r + b.r - 1e-6, label + ': circles apart');
    else assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0, label + ': rects apart');
  }
  if (L.kind === 'ffa') {
    const g = G.FFA_GEOM(n);
    assert.equal(g.zr, G.FS === 1 ? 300 : n >= 7 ? 340 : 380);
    assert.equal(g.ex, H() / 2 - g.zr - 60);
    for (const B of A) {
      assert.equal(B.zone.r, g.zr);
      close(Math.hypot(B.zone.cx - W() / 2, B.zone.cy - H() / 2), g.ex, 1);
      close(B.facing, Math.atan2(H() / 2 - B.zone.cy, W() / 2 - B.zone.cx), 1e-12);
    }
  } else {
    for (const B of A) {
      const south = B.zone.y0 > H() / 2;
      close(B.facing, south ? -Math.PI / 2 : Math.PI / 2, 0);
      assert.equal(south, (B.team === 0) === !((L.sw || 0) % 2), label + ': team 0 south unless swapped');
    }
  }
  return A;
}
group('armies', () => {
  check('BK and nkOf', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map(G.BK), [1, 1, 0.61, 0.54, 0.41, 0.41, 0.34, 0.34]);
    for (const f of NATIONS) {
      assert.equal(G.nkOf(f, 2), 1);
      assert.equal(G.nkOf(f, 3), G.NK[4][f]); assert.equal(G.nkOf(f, 4), G.NK[4][f]);
      assert.equal(G.nkOf(f, 5), G.NK[6][f]); assert.equal(G.nkOf(f, 6), G.NK[6][f]);
      assert.equal(G.nkOf(f, 7), G.NK[8][f]); assert.equal(G.nkOf(f, 8), G.NK[8][f]);
    }
    assert.equal(G.nkOf('nowhere', 6), 1);
  });
  check('all against all has its own correction (issue 88): NKF by the number of armies, team battles keep NK', () => {
    // seven or eight armies: NK[8] as it stood on 14 Dec 2026, then the tenth step of issue 88 (15 Dec 2026): India and Qin
    // up, Sparta and the Vikings down; whatever NK[8] becomes later
    assert.deepEqual(G.NKF[8], { macedon: 1.05, persia: 1.2, athens: 0.86, india: 1.2, qin: 1.35, sparta: 0.92, rome: 0.96, vikings: 0.84 });
    // seven armies a key of their own (eleventh step of issue 88, 15 Dec 2026): NKF[8] with the Vikings down and Persia up
    assert.deepEqual(G.NKF[7], { macedon: 1.05, persia: 1.35, athens: 0.86, india: 1.2, qin: 1.35, sparta: 0.92, rome: 0.96, vikings: 0.72 });
    // three and four armies as tuned in the third step of issue 88 (15 Dec 2026, site/tests/RESULTS.md)
    assert.deepEqual(G.NKF[3], { macedon: 0.74, persia: 1.55, athens: 0.79, india: 1.11, qin: 1.25, sparta: 0.69, rome: 1.09, vikings: 0.74 });
    assert.deepEqual(G.NKF[4], { macedon: 1.16, persia: 1.57, athens: 0.78, india: 1.31, qin: 1.47, sparta: 0.84, rome: 0.96, vikings: 0.83 });
    // five armies a key of their own (thirteenth step of issue 88, 16 Dec 2026)
    // NKF[6] with Rome down and Persia up; six armies keep NKF[6]
    assert.deepEqual(G.NKF[5], { macedon: 1.08, persia: 1.7, athens: 1, india: 1.43, qin: 1.4, sparta: 0.94, rome: 1, vikings: 0.88 });
    assert.deepEqual(G.NKF[6], { macedon: 1.08, persia: 1.58, athens: 1, india: 1.43, qin: 1.4, sparta: 0.94, rome: 1.12, vikings: 0.88 });
    for (const k of [3, 4, 5, 6, 7, 8]) assert.deepEqual(Object.keys(G.NKF[k]).sort(), [...NATIONS].sort(), 'NKF[' + k + '] names every nation');
    for (const f of NATIONS) {
      assert.equal(G.nkfOf(f, 2), 1);
      assert.equal(G.nkfOf(f, 3), G.NKF[3][f]); assert.equal(G.nkfOf(f, 4), G.NKF[4][f]);
      assert.equal(G.nkfOf(f, 5), G.NKF[5][f]); assert.equal(G.nkfOf(f, 6), G.NKF[6][f]);
      assert.equal(G.nkfOf(f, 7), G.NKF[7][f]); assert.equal(G.nkfOf(f, 8), G.NKF[8][f]);
    }
    assert.equal(G.nkfOf('nowhere', 3), 1);
    // every size: all against all uses NKF, a team battle of the same armies NK, and NK changes never reach all against all
    for (let n = 3; n <= 8; n++) {
      const F = G.buildArmies(ffa(n, NATIONS), 0);
      F.forEach(B => close(B.bk, G.BK(n) * G.nkfOf(B.faction, n), 1e-12));
      const a = Math.floor(n / 2), T = G.buildArmies(teams(a, a, NATIONS.slice(0, 2 * a)), 0);
      T.forEach(B => close(B.bk, G.BK(2 * a) * G.nkOf(B.faction, 2 * a), 1e-12));
      const key = n <= 4 ? 4 : n <= 6 ? 6 : 8, keep = JSON.stringify(G.NK[key]);
      for (const f of NATIONS) G.NK[key][f] = 2;
      try { assert.deepEqual(G.buildArmies(ffa(n, NATIONS), 0).map(B => [B.bk, B.cap]), F.map(B => [B.bk, B.cap]), 'NK does not reach all against all of ' + n); }
      finally { Object.assign(G.NK[key], JSON.parse(keep)); }
    }
  });
  check('all against all: the armies NKF gives (the first n nations, Historical picks), seven or eight armies from the tenth step', () => {
    const want = {
      // three and four armies: issue 88, third step (Persia one chariot more at three, a levy and a chariot at four; Macedon at
      // four trades its Companions for javelins; Qin at four five-five-two-two-one; sixth step: Macedon at three from its
      // PRESET_F pick, a phalanx and a Thessalian less)
      3: [['macedon', 16, '2-1-1-1-1-1-0'], ['persia', 35, '4-3-4-3-4'], ['athens', 17, '5-3-1-1-1']],
      // India from its all-against-all pick PRESET_F (issue 88, second step): no chariots at four armies
      // seventh step: at four armies Macedon a phalanx more, Persia an immortal more (the caps share 72 by weight, so Athens
      // and India lose one each)
      4: [['macedon', 16, '4-1-1-0-2-1-1'], ['persia', 22, '4-3-3-3-3'], ['athens', 10, '5-1-1-1-1'], ['india', 18, '3-6-3-2-0']],
      6: [['macedon', 9, '3-1-1-0-1-1-0'], ['persia', 14, '2-1-4-3-3'], ['athens', 8, '4-1-1-1-1'], ['india', 12, '2-4-3-2-1'], ['qin', 12, '4-3-2-1-1'], ['sparta', 8, '2-2-1-1-1-1']],
      // tenth step: India a swordsman and a horse more, Qin a halberd and a chariot more, Sparta a Spartiate for two helots,
      // the Vikings a bondi less (the caps share 72 by weight, so Persia's is one less, with the same army); twelfth step:
      // Persia an archer more (its cap one more, so Sparta's is one less and it fields a helot less)
      8: [['macedon', 8, '2-0-1-0-1-1-1'], ['persia', 9, '2-1-2-1-2'], ['athens', 6, '3-1-1-1-0'], ['india', 9, '1-3-2-2-1'], ['qin', 10, '3-2-1-1-2'], ['sparta', 6, '1-2-1-1-1-0'], ['rome', 7, '2-1-1-2-1'], ['vikings', 6, '1-3-0-1-1']],
    };
    // thirteenth step: five armies read NKF[5]: Persia a levy less, a horse and a chariot more (its cap one more, so Athens'
    // is one less, with the same army); later nations: Rome a hastati less (India's cap one more, the Vikings' one more)
    want[5] = [['macedon', 10, '3-1-1-0-1-1-0'], ['persia', 17, '1-1-5-4-3'], ['athens', 9, '4-2-1-1-1'], ['india', 14, '2-4-3-2-1'], ['qin', 14, '4-3-2-1-1']];
    for (const n of [3, 4, 5, 6, 8]) {
      const A = G.buildArmies(ffa(n, NATIONS), -1);
      assert.deepEqual(A.map(B => { const c = G.defaultSpec(B).c; return [B.faction, B.cap, ROSTER[B.faction].map(e => c[e.type] || 0).join('-')]; }), want[n], 'ffa ' + n);
    }
  });
  check('all against all: India\'s own pick PRESET_F at three and four armies only, fielded as written; team battles never read it', () => {
    const PF = G.PRESET_F;
    assert.deepEqual(Object.keys(PF).sort(), ['3', '4']);
    assert.deepEqual(PF[3], {   // sixth step: India without chariots, Macedon and Sparta picks of their own at three armies
      macedon: { Historical: { phalanx: 2, hypaspist: 1, hoplite: 1, companion: 1, thessalian: 1, archer: 1 } },
      india: { Historical: { elephant: 3, ind_inf: 5, ind_archer: 3, ind_cav: 2 } },
      sparta: { Historical: { spartiate: 2, perioikoi: 3, helot: 2, archer: 1, sp_cav: 1 } } });
    assert.deepEqual(PF[4], { india: { Historical: { elephant: 3, ind_inf: 6, ind_archer: 3, ind_cav: 2 } } });
    const india = (L, me = -1) => G.buildArmies(L, me).filter(B => B.faction === 'india').map(B => { const c = G.defaultSpec(B).c; return [B.nf, B.cap, ROSTER.india.map(e => c[e.type] || 0).join('-')]; });
    // India first, the others after it: the army fields the pick exactly (NKF puts the budget just above its cost)
    const mix = n => ffa(n, ['india', 'macedon', 'persia', 'athens', 'qin', 'sparta', 'rome', 'vikings']);
    assert.deepEqual(india(mix(3)), [[3, 22, '3-5-3-2-0']]);
    assert.deepEqual(india(mix(4)), [[4, 18, '3-6-3-2-0']]);
    assert.deepEqual(india(mix(6)), [[6, 12, '2-4-3-2-1']]);   // five or six armies: India's own pick, as before
    assert.deepEqual(india(mix(8)), [[8, 9, '1-3-2-2-1']]);   // tenth step: NKF[8] 1.2, its own Historical pick scaled
    // eleventh step: seven armies (every nation but Macedon) read NKF[7]: the Vikings a bondi less, Persia a chariot and an archer more
    const seven = G.buildArmies(ffa(7, NATIONS.slice(1)), -1).map(B => { const c = G.defaultSpec(B).c; return [B.faction, B.nf, ROSTER[B.faction].map(e => c[e.type] || 0).join('-')]; });
    assert.deepEqual(seven.filter(([f]) => f === 'vikings' || f === 'persia'), [['persia', 8, '2-1-2-2-2'], ['vikings', 8, '1-2-0-1-1']]);
    // thirteenth step: five armies (India to the Vikings) read NKF[5]: Rome a hastati less than at six armies; nf stays 6
    const five = G.buildArmies(ffa(5, NATIONS.slice(3)), -1).map(B => { const c = G.defaultSpec(B).c; return [B.faction, B.nf, B.cap, ROSTER[B.faction].map(e => c[e.type] || 0).join('-')]; });
    assert.deepEqual(five, [['india', 6, 17, '2-4-3-2-1'], ['qin', 6, 16, '4-3-2-1-1'], ['sparta', 6, 10, '2-2-1-1-1-1'], ['rome', 6, 11, '3-1-1-3-1'], ['vikings', 6, 10, '2-2-1-1-1']]);
    // every Indian army of an all-against-all of India alone gets it; budget and cap from NKF
    assert.deepEqual(india(ffa(3, 'india')), [[3, 23, '3-5-3-2-0'], [3, 23, '3-5-3-2-0'], [3, 23, '3-5-3-2-0']]);
    // Macedon and Sparta alone at three armies field their PRESET_F picks as written too
    const own = (L, f) => G.buildArmies(L, -1).map(B => { const c = G.defaultSpec(B).c; return ROSTER[f].map(e => c[e.type] || 0).join('-'); });
    assert.deepEqual(own(ffa(3, 'macedon'), 'macedon'), ['2-1-1-1-1-1-0', '2-1-1-1-1-1-0', '2-1-1-1-1-1-0']);
    assert.deepEqual(own(ffa(3, 'sparta'), 'sparta'), ['2-3-2-1-1-0', '2-3-2-1-1-0', '2-3-2-1-1-0']);
    // the Vikings at three armies (seventh step): NKF 0.74, a bondi less than at 0.84, from their own Historical pick
    assert.deepEqual(own(ffa(3, 'vikings'), 'vikings'), ['2-4-1-2-1', '2-4-1-2-1', '2-4-1-2-1']);
    // Sparta at four armies (eighth step): NKF 0.84, a helot less than at 0.85
    assert.deepEqual(own(ffa(4, 'sparta'), 'sparta'), ['2-3-1-1-1-1', '2-3-1-1-1-1', '2-3-1-1-1-1', '2-3-1-1-1-1']);
    // team battles and Friends vs computer: no nf, so PRESET_F is never read; the same armies with PRESET_F emptied
    const without = fn => { const keep = { 3: PF[3], 4: PF[4] }; delete PF[3]; delete PF[4]; try { return fn(); } finally { Object.assign(PF, keep); } };
    for (const L of [teams(2, 1, 'india'), teams(2, 2, 'india'), teams(3, 3, NATIONS.slice(2)), teams(2, 2, 'india', 'bots', 'general'), teams(4, 4, NATIONS)]) {
      const got = G.buildArmies(L, 0);
      assert.ok(got.every(B => B.nf === undefined), 'no nf outside all against all');
      const specs = L2 => G.buildArmies(L2, 0).map(B => JSON.stringify(G.defaultSpec(B).c));
      assert.deepEqual(specs(L), without(() => specs(L)));
    }
  });
  check('team battles: 1 v 1 to 4 v 4, even and uneven, every nation', () => {
    for (let a = 1; a <= 4; a++) for (let b = 1; b <= 4; b++) for (const f of NATIONS) checkArmies(teams(a, b, f), 0, `team ${a}v${b} ${f}`);
    checkArmies(teams(4, 4, NATIONS), 0, 'team 4v4 mixed');
    checkArmies(teams(3, 3, NATIONS.slice(2)), 0, 'team 3v3 mixed');
  });
  check('team battles: an uneven team\'s armies get the larger share', () => {
    const A = G.buildArmies(teams(3, 1, 'macedon'), 0), solo = A.find(B => B.team === 1);
    close(solo.bk, 3 * A[0].bk * (1 + G.UNEVEN[4]) ** 2, 1e-12);
    close(A.filter(B => B.team === 0).reduce((t, B) => t + B.bk, 0) * (1 + G.UNEVEN[4]) ** 2, solo.bk, 1e-12);
  });
  check('uneven teams (issue 87): the smaller team\'s bonus, exact values; even teams and all against all unchanged', () => {
    assert.deepEqual({ ...G.UNEVEN }, UNEVEN_87);
    for (let n = 2; n <= 8; n++) assert.equal(G.unevenK(n, 0), 1, 'no bonus without a missing army, ' + n);
    close(G.unevenK(3, 1), 1 + UNEVEN_87[4]); close(G.unevenK(4, 2), (1 + UNEVEN_87[4]) ** 2);
    close(G.unevenK(5, 1), 1 + UNEVEN_87[6]); close(G.unevenK(6, 2), (1 + UNEVEN_87[6]) ** 2); close(G.unevenK(5, 3), (1 + UNEVEN_87[6]) ** 3);
    close(G.unevenK(7, 1), 1 + UNEVEN_87[8]);
    const nk = (f, n) => G.nkOf(f, n);
    // 2 v 1, 3 v 2, 4 v 3 of the Romans: budget share and cap of each army, the larger team as before the bonus
    const R = (a, b) => G.buildArmies(teams(a, b, 'rome'), 0).map(B => [B.team, +B.bk.toFixed(12), B.cap]);
    assert.deepEqual(R(2, 1), [[0, +(0.61 * nk('rome', 3)).toFixed(12), 17], [0, +(0.61 * nk('rome', 3)).toFixed(12), 17], [1, +(1.22 * nk('rome', 3) * (1 + UNEVEN_87[4])).toFixed(12), 35]]);
    assert.deepEqual(R(3, 2).map(x => x[2]), [11, 11, 11, 17, 17]);
    assert.deepEqual(R(4, 3).map(x => x[2]), [8, 8, 8, 8, 11, 11, 11]);
    close(R(4, 3)[4][1], 0.34 * nk('rome', 7) * 4 / 3 * (1 + UNEVEN_87[8]), 1e-11);
    close(R(3, 2)[3][1], 0.41 * nk('rome', 5) * 3 / 2 * (1 + UNEVEN_87[6]), 1e-11);
    // the larger team's armies are exactly those of the same lineup before issue 87 (share without bonus, same cap)
    for (const f of NATIONS) for (const [a, b] of [[2, 1], [3, 1], [4, 1], [3, 2], [4, 2], [4, 3]]) {
      const A = G.buildArmies(teams(a, b, f), 0), n = a + b;
      for (const B of A.filter(B => B.team === 0)) close(B.bk, G.BK(n) * nk(f, n) * halfK(teams(a, b, f), A, B), 1e-12);
      const S = A.filter(B => B.team === 1);
      for (const B of S) close(B.bk, G.BK(n) * nk(f, n) * a / b * (1 + G.UNEVEN[n <= 4 ? 4 : n <= 6 ? 6 : 8]) ** (a - b) * halfK(teams(a, b, f), A, B), 1e-12);
      assert.ok(S.reduce((t, B) => t + G.budgetOf(B, f), 0) > A.filter(B => B.team === 0).reduce((t, B) => t + G.budgetOf(B, f), 0), `${a}v${b} ${f}: the smaller team has more budget`);
    }
  });
  check('team battles: places swap ends on odd rematches', () => {
    const L = teams(2, 2, 'rome'); L.sw = 1;
    const A = checkArmies(L, 0, 'team 2v2 swapped');
    assert.ok(A[0].zone.y0 < 1000 && A[2].zone.y0 > 1000);
  });
  check('Friends vs computer: 1 to 4 players at every level, the computer\'s budget factor', () => {
    for (let a = 1; a <= 4; a++) for (const lvl of Object.keys(LEVELS)) for (const f of ['persia', 'india', 'vikings']) {
      const A = checkArmies(teams(a, a, ['macedon', f].flatMap(x => Array(a).fill(x)), 'bots', lvl), 0, `bots ${a} ${lvl} ${f}`);
      const me = A[0], bot = A.find(B => B.team === 1);
      close(bot.bk / G.nkOf(bot.faction, 2 * a), me.bk / G.nkOf(me.faction, 2 * a) * LEVELS[lvl].bud, 1e-12);
      assert.equal(bot.level, lvl);
    }
  });
  check('all against all: 3 to 8 armies, round zones on a circle, rotated on rematches', () => {
    for (let n = 3; n <= 8; n++) {
      checkArmies(ffa(n, 'macedon'), 0, `ffa ${n} same`);
      checkArmies(ffa(n, NATIONS), 2, `ffa ${n} mixed`);
      const A0 = G.buildArmies(ffa(n, 'athens'), 0), L1 = ffa(n, 'athens'); L1.sw = 1;
      const A1 = checkArmies(L1, 0, `ffa ${n} rematch`);
      for (let j = 0; j < n; j++) { const k = (j + 1) % n; assert.equal(A1[j].zone.cx, A0[k].zone.cx); assert.equal(A1[j].zone.cy, A0[k].zone.cy); }
    }
  });
  check('owners: this page local, friends peer, the computer ai, levels kept for the computer only', () => {
    const L = lineup('team', [[0, 'h', 0, 'macedon'], [1, 'p', 0, 'athens'], [4, 'a', 1, 'persia', 'general'], [5, 'o', 1, 'qin', 'captain']]);
    const A = G.buildArmies(L, 1);
    assert.deepEqual(A.map(B => B.owner), ['peer', 'local', 'ai', 'ai'], 'an open place plays as the computer');
    assert.deepEqual(A.map(B => B.level), ['major', 'major', 'general', 'major']);
    const F = G.buildArmies(lineup('ffa', [[0, 'h', 0, 'nowhere'], [2, 'a', 0, 'rome', 'nope'], [5, 'a', 0, 'india', 'captain']], 'crossroads'), -1);
    assert.equal(F[0].faction, 'macedon'); assert.equal(F[1].level, 'major'); assert.equal(F[2].level, 'captain');
    assert.deepEqual(F.map(B => B.slot), [0, 2, 5]);
    assert.ok(F.every(B => B.owner !== 'local'));
  });
  check('caps: 72 shared by weight, 9 each with eight equal armies', () => {
    const A = G.buildArmies(ffa(8, 'macedon'), 0);
    assert.deepEqual(A.map(B => B.cap), Array(8).fill(8));
    const B2 = G.buildArmies(teams(1, 1, 'sparta'), 0);
    assert.deepEqual(B2.map(B => B.cap), [35, 35]);
  });
  check('assignPals: clashing nations get distinct spare tints', () => {
    const mk = facs => facs.map((faction, id) => ({ id, faction }));
    // up to seven armies of one nation: every army a colour unlike every other
    for (const f of NATIONS) for (let n = 2; n <= 7; n++) {
      const same = mk(Array(n).fill(f));
      G.assignPals(same);
      assert.equal(same[0].pal, FACTIONS[f].pal, 'the first keeps its nation\'s colours');
      assert.equal(new Set(same.map(B => B.pal.id)).size, n, `${n} ${f}: distinct colours`);
      for (let i = 1; i < n; i++) assert.match(same[i].pal.id, /t\d$/);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.equal(G.palClash(same[i].pal, same[j].pal), false, `${n} ${f}: armies ${i} and ${j} clash`);
    }
    // eight of one nation: eight distinct colours, no two clashing (issue 51, 13 Dec 2026: before the emerald and
    // ultramarine tints the eighth Macedonian or Viking army fell back to the teal, which clashes with the first)
    for (const f of NATIONS) {
      const same = mk(Array(8).fill(f));
      G.assignPals(same);
      assert.equal(same[0].pal, FACTIONS[f].pal, 'the first keeps its nation\'s colours');
      assert.equal(new Set(same.map(B => B.pal.id)).size, 8, `8 ${f}: distinct colours`);
      for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) assert.equal(G.palClash(same[i].pal, same[j].pal), false, `8 ${f}: armies ${i} and ${j} clash`);
    }
    // every tint clashes with no other tint, and every nation has at least seven tints unlike its own colours
    G.TINTS.forEach((t, i) => G.TINTS.forEach((u, j) => { if (i < j) assert.equal(G.palClash(t, u), false, `tints ${i} and ${j} clash`); }));
    for (const f of NATIONS) assert.ok(G.TINTS.filter(t => !G.palClash(FACTIONS[f].pal, t)).length >= 7, f);
    // any eight nations in any order (seeded sample of 2,000 lineups): no two armies clash
    let seed = 51;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let k = 0; k < 2000; k++) {
      const n = 2 + Math.floor(rnd() * 7), A = mk(Array.from({ length: n }, () => NATIONS[Math.floor(rnd() * NATIONS.length)]));
      G.assignPals(A);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.equal(G.palClash(A[i].pal, A[j].pal), false, `${A.map(B => B.faction)}: armies ${i} and ${j} clash`);
    }
    const two = mk(['macedon', 'macedon']);
    G.assignPals(two);
    assert.equal(two[1].pal.inf, G.TINTS.find(t => !G.palClash(FACTIONS.macedon.pal, t)).inf, 'the second of two alike wears the first spare tint unlike the first');
    assert.equal(two[1].pal.inf, G.TINTS[1].inf, 'for the Macedonians the gold (the teal is too close to their blue)');
    // nations that do not clash keep their own colours
    for (const a of NATIONS) for (const b of NATIONS) {
      const p = mk([a, b]); G.assignPals(p);
      if (!G.palClash(FACTIONS[a].pal, FACTIONS[b].pal)) assert.equal(p[1].pal, FACTIONS[b].pal);
      else assert.notEqual(p[1].pal.id, FACTIONS[b].pal.id);
      assert.equal(G.palClash(p[0].pal, p[1].pal), false);
    }
  });
});

// ---------------------------------------------------------------- specs
group('specs', () => {
  set('KIND', 'team');
  check('presetFor: Classic takes every preset as written', () => {
    for (const f of NATIONS) for (const [name, c] of Object.entries(PRESETS[f])) {
      assert.equal(G.presetFor('mac', f, name), c);
      assert.ok(cost(f, c) <= FACTIONS[f].budget, `${f} ${name} within its budget`);
    }
  });
  check('presetFor: every nation and preset, scaled within budget and cap, at 2 to 8 armies', () => {
    let n = 0;
    for (const f of NATIONS) for (const [a, b] of [[1, 1], [2, 2], [3, 3], [4, 4], [3, 1], [1, 2]]) {
      const A = G.buildArmies(teams(a, b, f), 0);
      for (const B of A) for (const [name, c0] of Object.entries(PRESETS[f])) {
        const c = G.presetFor(B, f, name), bud = G.budgetOf(B, f);
        assert.ok(cost(f, c) <= bud, `${f} ${name} ${a}v${b}: cost ${cost(f, c)} over ${bud}`);
        assert.ok(units(f, c) <= B.cap, `${f} ${name} ${a}v${b}: ${units(f, c)} units over cap ${B.cap}`);
        assert.ok(units(f, c) >= 1, `${f} ${name}: at least one unit`);
        const pick = ((PRESET_N[B.nb] || {})[f] || {})[name] || c0;
        for (const e of ROSTER[f]) {
          if (!pick[e.type]) assert.equal(c[e.type], 0, `${f} ${name}: no ${e.type} the pick does not have`);
          else assert.ok(c[e.type] <= pick[e.type] || units(f, c) <= B.cap, `${f} ${name}: ${e.type}`);
        }
        // nothing more of the pick's kinds fits: the scaling spends the budget it can
        const more = ROSTER[f].filter(e => pick[e.type] && c[e.type] < pick[e.type] && cost(f, c) + e.cost <= bud && units(f, c) < B.cap);
        assert.deepEqual(more.map(e => e.type), [], `${f} ${name} ${a}v${b}: a kind still fits`);
        n++;
      }
    }
    assert.ok(n > 300);
  });
  check('presetFor: the PRESET_N picks at five or six armies (Rome 3-1-1-3-1, Vikings 3-3-1-1-1, Persians 1-1-3-2-2)', () => {
    for (const [a, b] of [[3, 3], [3, 2]]) for (const f of ['rome', 'vikings', 'persia']) {
      const A = G.buildArmies(teams(a, b, f), 0);
      for (const B of A.filter(B => B.team === 0)) {
        assert.equal(B.nb, 6);
        assert.deepEqual(full(f, G.presetFor(B, f, 'Historical')), full(f, PRESET_N[6][f].Historical), `${f} at ${a}v${b}`);
      }
    }
    // at four armies they scale from their own pick again
    const A4 = G.buildArmies(teams(2, 2, 'rome'), 0);
    assert.notDeepEqual(full('rome', G.presetFor(A4[0], 'rome', 'Historical')), full('rome', PRESET_N[6].rome.Historical));
  });
  check('presetFor: the PRESET_N picks at seven or eight armies in team battles, never in all against all (issue 24)', () => {
    const P8 = PRESET_N[8];
    assert.ok(P8 && Object.keys(P8).length >= 1);
    for (const f of Object.keys(P8)) {
      const A8 = G.buildArmies(teams(4, 4, f), 0);
      for (const B of A8) {
        assert.equal(B.nb, 8);
        if (halfK(teams(4, 4, f), A8, B) !== 1) continue;   // the half-steps (issue 24), checked below
        assert.deepEqual(full(f, G.presetFor(B, f, 'Historical')), full(f, P8[f].Historical), `${f} at 4v4`);
      }
      // all against all of eight scales the nation's own pick as before
      const F = G.buildArmies(ffa(8, f), 0), with8 = F.map(B => G.presetFor(B, f, 'Historical'));
      delete PRESET_N[8];
      try { assert.deepEqual(with8, F.map(B => G.presetFor(B, f, 'Historical')), `${f} all against all of eight`); } finally { PRESET_N[8] = P8; }
    }
  });
  check('4 v 4 half-steps (issue 24): every fourth Macedonian and every fourth Roman army in a team one unit off, caps unchanged', () => {
    assert.deepEqual(G.NKH, { macedon: [1.00, 4], rome: [1.00, 4] });
    const picks = L => G.buildArmies(L, 0).map(B => ROSTER[B.faction].map(e => G.defaultSpec(B).c[e.type] || 0).join('-'));
    const caps = L => G.buildArmies(L, 0).map(B => B.cap);
    const M = '2-1-0-0-1-1-1', m = '1-1-0-0-1-1-1', R = '3-0-1-2-1', r = '3-0-1-3-1', A = '4-0-1-1-0';
    // a team of four Macedonian armies fields three of the pick and one a phalanx less; Rome one a velites more where its cap is 8
    assert.deepEqual(picks(teams(4, 4, ['macedon', 'macedon', 'macedon', 'macedon', 'athens', 'athens', 'athens', 'athens'])), [M, M, M, m, A, A, A, A]);
    assert.deepEqual(picks(teams(4, 4, ['rome', 'rome', 'rome', 'rome', 'athens', 'athens', 'athens', 'athens'])), [R, R, R, r, A, A, A, A]);
    assert.deepEqual(picks(teams(4, 4, ['athens', 'athens', 'athens', 'athens', 'rome', 'rome', 'rome', 'rome'])), [A, A, A, A, R, R, R, r]);
    // against Macedon Rome's cap is 7, so its half-step has no room; Macedon still steps down
    assert.deepEqual(picks(teams(4, 4, ['rome', 'rome', 'rome', 'rome', 'macedon', 'macedon', 'macedon', 'macedon'])), [R, R, R, R, M, M, M, m]);
    // counted per nation within a team: a mixed team's two Macedonian armies keep the pick, as does a lone one
    assert.deepEqual(picks(teams(4, 4, ['macedon', 'athens', 'macedon', 'athens', 'athens', 'athens', 'athens', 'macedon'])), [M, A, M, A, A, A, A, M]);
    // uneven 4 v 3 and Friends vs computer too; the caps are those without the half-steps
    const L43 = teams(4, 3, 'macedon'), Lb = teams(4, 4, 'rome', 'bots'), keep = G.NKH;
    const with43 = [picks(L43), caps(L43), caps(Lb)];
    assert.deepEqual(with43[0], [M, M, M, m, '3-2-0-0-1-1-1', '3-2-0-0-1-1-1', '3-2-0-0-1-1-1']);   // the smaller team's larger budget fills its pick either way
    for (const k of Object.keys(keep)) delete keep[k];
    try { assert.deepEqual([caps(L43), caps(Lb)], with43.slice(1)); } finally { Object.assign(keep, { macedon: [1.00, 4], rome: [1.00, 4] }); }
    // six armies or fewer, and all against all, never read NKH
    assert.deepEqual(picks(teams(3, 3, 'macedon')).slice(0, 2), picks(teams(3, 3, 'macedon')).slice(1, 3));
    const F8 = picks(ffa(8, 'macedon'));
    assert.ok(F8.every(p => p === F8[0]), 'all against all of eight: every Macedonian army alike');
  });
  check('validateSpec accepts every preset unchanged, in every formation, Classic and scaled', () => {
    const forms = FORMATIONS.map(x => x.id).filter(x => x !== 'custom');
    for (const f of NATIONS) for (const name of Object.keys(PRESETS[f])) {
      for (const pos of ['mac', 'per']) for (const fm of forms) {
        const v = G.validateSpec(pos, { faction: f, f: fm, c: PRESETS[f][name] });
        assert.deepEqual(v, { faction: f, f: fm, c: full(f, PRESETS[f][name]) });
      }
      for (const B of G.buildArmies(teams(3, 3, f), 0)) {
        const c = G.presetFor(B, f, name), v = G.validateSpec(B, { faction: f, f: 'deep', c });
        assert.deepEqual(v, { faction: f, f: 'deep', c: full(f, c) });
      }
      assert.deepEqual(G.defaultSpec('mac', f), { faction: f, f: 'line', c: full(f, PRESETS[f].Historical) });
    }
  });
  check('validateSpec: unknown nation and formation fall back to the position\'s own', () => {
    assert.equal(G.validateSpec('per', { faction: 'nowhere', c: {} }).faction, 'persia');
    assert.equal(G.validateSpec('mac', null).faction, 'macedon');
    assert.equal(G.validateSpec('mac', { faction: 'qin', f: 'zigzag', c: {} }).f, 'line');
    const B = G.buildArmies(teams(2, 2, 'india'), 0)[0];
    assert.equal(G.validateSpec(B, { faction: 'rome', c: {} }).faction, 'india', 'an army\'s nation is fixed by its place');
  });
  check('validateSpec rejects over budget: counts trimmed to fit, in roster order', () => {
    set('rules', { obj: false, clock: 12, hc: { mac: 100, per: 80 }, x: 0, fl: 0 });
    let v = G.validateSpec('mac', { faction: 'macedon', c: { phalanx: 20 } });
    assert.equal(v.c.phalanx, 14); assert.equal(cost('macedon', v.c), 1400);
    v = G.validateSpec('per', { faction: 'macedon', c: { phalanx: 20 } });
    assert.equal(v.c.phalanx, 11, 'the 80% handicap');
    v = G.validateSpec('mac', { faction: 'macedon', c: { phalanx: 10, hypaspist: 10, companion: 5 } });
    assert.deepEqual([v.c.phalanx, v.c.hypaspist, v.c.companion], [10, 4, 0]);
    for (const f of NATIONS) {
      const huge = Object.fromEntries(ROSTER[f].map(e => [e.type, 99]));
      const w = G.validateSpec('mac', { faction: f, c: huge });
      assert.ok(cost(f, w.c) <= FACTIONS[f].budget && cost(f, w.c) > FACTIONS[f].budget - Math.max(...ROSTER[f].map(e => e.cost)));
    }
    v = G.validateSpec('mac', { faction: 'athens', c: { ath_hoplite: -3, peltast: 'x', ath_archer: 2.7, ath_cav: Infinity } });
    assert.deepEqual([v.c.ath_hoplite, v.c.peltast, v.c.ath_archer], [0, 0, 2]);
    assert.ok(cost('athens', v.c) <= 1700);
    set('rules', { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0, fl: 0 });
  });
  check('validateSpec rejects over the unit cap', () => {
    for (const n of [4, 8]) for (const f of NATIONS) {
      const B = G.buildArmies(ffa(n, f), 0)[0];
      const cheap = ROSTER[f].reduce((b, e) => e.cost < b.cost ? e : b);
      const v = G.validateSpec(B, { faction: f, c: { [cheap.type]: 50 } });
      assert.equal(v.c[cheap.type], Math.min(B.cap, Math.floor(G.budgetOf(B, f) / cheap.cost)), `${f} ${n}`);
      const all = G.validateSpec(B, { faction: f, c: Object.fromEntries(ROSTER[f].map(e => [e.type, 9])) });
      assert.ok(units(f, all.c) <= B.cap && cost(f, all.c) <= G.budgetOf(B, f));
    }
  });
  check('validateSpec: stratagems go to a unit that suits them, unknown ones are dropped', () => {
    const c = PRESETS.macedon.Historical, list = G.unitList('macedon', c);
    const firstInf = list.findIndex(u => STRATAGEMS.stakes.unit(u.type)), cavIdx = list.findIndex(u => T[u.type].cav);
    assert.ok(firstInf >= 0 && cavIdx >= 0);
    const vs = (st, side = 'mac') => G.validateSpec(side, { faction: 'macedon', c, st }).st;
    assert.deepEqual(vs({ k: 'stakes', u: cavIdx }), { k: 'stakes', u: firstInf }, 'stakes on cavalry moved to infantry');
    assert.deepEqual(vs({ k: 'stakes', u: 1 }), { k: 'stakes', u: 1 });
    assert.deepEqual(vs({ k: 'flank', u: 0, s: 'l' }), { k: 'flank', u: cavIdx, s: 'l' }, 'flank march on infantry moved to cavalry');
    assert.deepEqual(vs({ k: 'flank', u: cavIdx, s: 'up' }), { k: 'flank', u: cavIdx, s: 'r' });
    assert.deepEqual(vs({ k: 'fwd', u: 3 }), { k: 'fwd' });
    assert.deepEqual(vs({ k: 'vet', u: 999 }), { k: 'vet', u: 0 });
    assert.equal(vs({ k: 'none' }), undefined);
    assert.equal(vs({ k: 'poison' }), undefined);
    const noCav = G.validateSpec('mac', { faction: 'macedon', c: { phalanx: 3 }, st: { k: 'flank', u: 0 } });
    assert.equal(noCav.st, undefined, 'a flank march with no cavalry is dropped');
  });
  check('validateSpec: custom positions are fitted into the zone (rect and circle, forward camp), a wrong count drops them', () => {
    const c = { phalanx: 2, companion: 1 }, Z = { ...G.ZONES.mac };
    const pos = [[-500, -500], [99999, 99999], [Z.x0 + 10, Z.y0 + 10], [(Z.x0 + Z.x1) / 2, (Z.y0 + Z.y1) / 2]];
    const v = G.validateSpec('mac', { faction: 'macedon', f: 'custom', c, pos });
    assert.equal(v.f, 'custom');
    assert.deepEqual(v.pos, [[Z.x0, Z.y0], [Z.x1, Z.y1], [Z.x0 + 10, Z.y0 + 10], [Math.round((Z.x0 + Z.x1) / 2), Math.round((Z.y0 + Z.y1) / 2)]]);
    const short = G.validateSpec('mac', { faction: 'macedon', f: 'custom', c, pos: pos.slice(1) });
    assert.equal(short.f, 'line'); assert.equal(short.pos, undefined);
    // a forward camp: the zone reaches 150 further towards the enemy (north for 'mac')
    const fw = G.validateSpec('mac', { faction: 'macedon', f: 'custom', c, pos, st: { k: 'fwd' } });
    assert.deepEqual(fw.pos[0], [Z.x0, Z.y0 - 150]);
    // a round zone of all against all
    const B = G.buildArmies(ffa(5, 'qin'), 0)[1], R = B.zone;
    const p5 = [[0, 0], [R.cx, R.cy], [R.cx + 3 * R.r, R.cy], [R.cx, R.cy - 2 * R.r]];
    const vc = G.validateSpec(B, { faction: 'qin', f: 'custom', c: { [ROSTER.qin[0].type]: 3 }, pos: p5 });
    assert.equal(vc.f, 'custom');
    for (const [x, y] of vc.pos) assert.ok(Math.hypot(x - R.cx, y - R.cy) <= R.r + 1, 'inside the circle');
    assert.deepEqual(vc.pos[1], [R.cx, R.cy]);
    assert.deepEqual(vc.pos[2], [Math.round(R.cx + R.r), R.cy]);
  });
  check('packSpec/specFrom round trip, through JSON, with stratagem and custom positions', () => {
    for (const f of NATIONS) for (const L of [teams(2, 2, f), ffa(6, f)]) for (const B of G.buildArmies(L, 0)) {
      const d = G.defaultSpec(B);
      const back = G.specFrom(B, JSON.parse(JSON.stringify(G.packSpec(d))));
      assert.deepEqual(back, d);
      const list = G.unitList(f, d.c), Z = B.zone;
      const pos = Array.from({ length: list.length + 1 }, (_, i) => G.fitZone(Z, Math.round(Z.x0 + (i + 1) * 7), Math.round((Z.y0 + Z.y1) / 2)));
      const s = G.validateSpec(B, { ...d, f: 'custom', pos, st: { k: 'vet', u: list.length - 1 } });
      assert.equal(s.f, 'custom');
      assert.deepEqual(G.specFrom(B, JSON.parse(JSON.stringify(G.packSpec(s)))), s);
    }
  });
  check('specFrom: missing, rubbish or another nation\'s spec gives the default', () => {
    const B = G.buildArmies(teams(2, 2, 'sparta'), 0)[1];
    assert.deepEqual(G.specFrom(B, null), G.defaultSpec(B));
    assert.deepEqual(G.specFrom(B, 'x'), G.defaultSpec(B));
    assert.deepEqual(G.specFrom(B, ['athens', 'line', [9, 9, 9]]), G.defaultSpec(B));
    const s = G.specFrom(B, ['sparta', 'right', 'nope', 0, 0]);
    assert.equal(s.f, 'right'); assert.equal(units('sparta', s.c), 0);
  });
  check('moveSpec: custom positions keep their place in the army\'s own frame on another start', () => {
    const L0 = teams(2, 2, 'macedon'), L1 = teams(2, 2, 'macedon'); L1.sw = 1;
    const A0 = G.buildArmies(L0, 0), A1 = G.buildArmies(L1, 0);
    const own = (A, [x, y]) => [(x - A.ox) * A.rgt[0] + (y - A.oy) * A.rgt[1], (x - A.ox) * A.fwd[0] + (y - A.oy) * A.fwd[1]];
    for (let i = 0; i < 4; i++) {
      const Z = A0[i].zone, pos = [[Z.x0 + 20, Z.y0 + 30], [Z.x1 - 40, Z.y1 - 5], [A0[i].ox, A0[i].oy]];
      const s = { faction: 'macedon', f: 'custom', c: { phalanx: 2 }, pos };
      const m = G.moveSpec(s, A0[i], A1[i]);
      assert.notEqual(m, s); assert.equal(m.c, s.c);
      m.pos.forEach((p, k) => assert.deepEqual(own(A1[i], p), own(A0[i], pos[k])));
      assert.deepEqual(G.moveSpec(m, A1[i], A0[i]).pos, pos, 'and back again');
    }
    const plain = { faction: 'macedon', f: 'line', c: {} };
    assert.equal(G.moveSpec(plain, A0[0], A1[0]), plain, 'no positions: the same spec');
  });
  set('KIND', 'classic');
});

// ---------------------------------------------------------------- field and flood
group('field', () => {
  check('setMap: the standard field, Classic maps only', () => {
    G.setField('river', 8);
    G.setMap('river');
    assert.deepEqual([G.FS, W(), H(), G.mapId], [1, 3200, 2000, 'river']); assert.equal(G.MAP, MAPS.river);
    G.setMap('crossroads'); assert.equal(G.mapId, 'plain'); assert.equal(G.MAP, MAPS.plain);
    G.setMap('moon'); assert.equal(G.MAP, MAPS.plain);
  });
  check('setField: up to four armies the standard field, five to eight 1.5 times larger, every feature scaled', () => {
    for (const n of [2, 3, 4]) { G.setField('river', n); assert.deepEqual([G.FS, W(), H()], [1, 3200, 2000]); assert.equal(G.MAP, MAPS.river); }
    for (const n of [5, 6, 7, 8]) {
      G.setField('river', n);
      assert.deepEqual([G.FS, W(), H()], [1.5, 4800, 3000]);
      const R = G.MAP.river, R0 = MAPS.river.river;
      assert.equal(R.w, R0.w * 1.5); assert.equal(R.fordR, R0.fordR * 1.5);
      assert.deepEqual(R.fords, R0.fords.map(x => x * 1.5));
      assert.deepEqual(R.pts, R0.pts.map(([x, y]) => [x * 1.5, y * 1.5]));
      assert.deepEqual(G.MAP.hills, MAPS.river.hills.map(h => ({ ...h, x: h.x * 1.5, y: h.y * 1.5, rx: h.rx * 1.5, ry: h.ry * 1.5 })));
      assert.equal(MAPS.river.river.w, 84, 'the map itself is not changed');
    }
    G.setField('swamp', 6); assert.equal(G.mapId, 'plain');
    for (const n of [3, 4, 5, 8]) {
      G.setField('crossroads', n);
      assert.equal(G.MAP.hills.length, n + 1); assert.equal(G.MAP.spots.length, n + 1);
      assert.deepEqual(G.MAP.spots[0], [W() / 2, H() / 2, 2]);
      assert.equal(G.MAP.hills[0].rx, 300 * G.FS);
    }
  });
  check('heightAt: hill tops, open ground, capped at 1, scaled with the field', () => {
    G.setMap('hills');
    close(G.heightAt(1600, 1000), 0.9); assert.equal(G.heightAt(0, 0), 0); assert.equal(G.heightAt(1600, 20), 0);
    close(G.heightAt(880, 1260), 0.6); close(G.heightAt(3200 - 880, 2000 - 1260), 0.6, 1e-9);
    const half = G.heightAt(1600 + 330 * Math.SQRT1_2, 1000);   // d = 0.5: 0.9 * 0.5^2
    close(half, 0.225);
    G.setField('hills', 6); close(G.heightAt(2400, 1500), 0.9); close(G.heightAt(880 * 1.5, 1260 * 1.5), 0.6);
    G.setMap('plain');
    for (let x = 0; x <= 3200; x += 160) for (let y = 0; y <= 2000; y += 100) { const h = G.heightAt(x, y); assert.ok(h >= 0 && h <= 1); }
  });
  check('waterAt and riverY: dry ground, river, the fords', () => {
    G.setMap('plain'); assert.equal(G.waterAt(1600, 1000), 0);
    G.setMap('river');
    assert.equal(G.riverY(1600), 1000); assert.equal(G.riverY(1000), 1060); assert.equal(G.riverY(750), 1010);
    assert.equal(G.waterAt(1200, G.riverY(1200)), 1);
    assert.equal(G.waterAt(1600, 1000), 2); assert.equal(G.waterAt(820 + 79, G.riverY(899)), 2); assert.equal(G.waterAt(820 + 81, G.riverY(901)), 1);
    assert.equal(G.waterAt(1200, G.riverY(1200) + 41), 1); assert.equal(G.waterAt(1200, G.riverY(1200) + 43), 0);
    assert.equal(G.waterAt(1200, 300), 0);
    G.setField('river', 6); assert.equal(G.waterAt(2400, 1500), 2); assert.equal(G.waterAt(1800, G.riverY(1800)), 1);
  });
  check('terrainSpeed: river, ford, uphill, flood water', () => {
    set('rules', { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0, fl: 0 }); set('time', 0);
    G.setMap('river');
    assert.equal(G.terrainSpeed(1600, 400, 0, 1), 1);
    assert.equal(G.terrainSpeed(1200, G.riverY(1200), 0, 1), 0.35);
    assert.equal(G.terrainSpeed(1600, 1000, 0, 1), 0.8);
    G.setMap('hills');
    const up = G.terrainSpeed(1600 - 250, 1000, 1, 0), down = G.terrainSpeed(1600 + 100, 1000, 1, 0);
    assert.ok(up < 1 && up >= 0.6, 'uphill slower, at least 0.6: ' + up); assert.equal(down, 1, 'downhill not slowed');
    close(up, Math.max(0.6, 1 - (G.heightAt(1380, 1000) - G.heightAt(1350, 1000)) * 2.5));
    G.setMap('plain');
    set('rules', { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0, fl: 3 }); set('time', 480);
    assert.equal(G.terrainSpeed(50, 1000, 0, 1), 0.55, 'flood water');
    assert.equal(G.terrainSpeed(1600, 1000, 0, 1), 1, 'the dry centre');
    set('rules', { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0, fl: 0 }); set('time', 0);
  });
  check('rangeOf: longer from high ground', () => {
    G.setMap('hills');
    assert.equal(G.rangeOf({ t: { range: 200 }, x: 100, y: 100 }), 200);
    close(G.rangeOf({ t: { range: 200 }, x: 1600, y: 1000 }), 200 * 1.27);
    assert.equal(G.rangeOf({ t: { range: 0 }, x: 1600, y: 1000 }), 0);
    G.setMap('plain');
  });
  check('flood: dryR at start, middle and end for every speed; off means no water', () => {
    set('rules', { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0, fl: 0 });
    assert.equal(G.dryR(0), 9); assert.equal(G.dryR(1e6), 9);
    set('time', 1e6); assert.equal(G.wetAt(0, 0), false);
    assert.deepEqual(FLOODS.slice(1).map(f => [f.a, f.b]), [[180, 960], [120, 720], [60, 480]]);
    for (const fl of [1, 2, 3]) {
      set('rules', { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0, fl });
      const { a, b } = FLOODS[fl];
      assert.equal(G.dryR(0), 1.5); assert.equal(G.dryR(a), 1.5);
      assert.equal(G.dryR(b), G.FLOOD_MIN); assert.equal(G.dryR(b + 1000), 0.3);
      close(G.dryR((a + b) / 2), 1.42 - 1.12 * (1 - Math.pow(0.5, 1.5)));
      close(G.dryR(a + 1e-9), 1.42, 1e-6);
      let last = 2;
      for (let t = a; t <= b; t += (b - a) / 50) { const r = G.dryR(t); assert.ok(r <= last + 1e-12); last = r; }
    }
  });
  check('flood: wetAt and floodD on the standard and the large field', () => {
    set('rules', { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0, fl: 2 });
    for (const n of [2, 6]) {
      G.setField('plain', n);
      const cx = W() / 2, cy = H() / 2;
      assert.equal(G.floodD(cx, cy), 0); close(G.floodD(W(), cy), 1); close(G.floodD(0, 0), Math.SQRT2);
      set('time', 0); assert.equal(G.wetAt(0, 0), false, 'corners dry before the water starts');
      set('time', 720);
      assert.equal(G.wetAt(cx, cy), false); assert.equal(G.wetAt(0, 0), true);
      assert.equal(G.wetAt(cx + 0.29 * cx, cy), false); assert.equal(G.wetAt(cx + 0.31 * cx, cy), true);
      assert.equal(G.wetAt(cx, cy - 0.31 * cy), true);
    }
    set('rules', { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0, fl: 0 }); set('time', 0); G.setMap('plain');
  });
  check('flood: dryPoint pulls a point straight in to the dry radius', () => {
    for (const n of [2, 8]) {
      G.setField('plain', n);
      const cx = W() / 2, cy = H() / 2;
      assert.deepEqual(G.dryPoint(cx + 10, cy - 20, 0.5), [cx + 10, cy - 20], 'already dry: unchanged');
      for (const [x, y, k] of [[0, 0, 0.5], [W(), cy, 0.3], [cx + 5, 0, 1], [W() * 0.9, H() * 0.2, 0.75]]) {
        const [px, py] = G.dryPoint(x, y, k);
        close(G.floodD(px, py), k, 1e-9);
        close((px - cx) * (y - cy), (py - cy) * (x - cx), 1e-6);   // on the same ray from the centre
        assert.ok(Math.sign(px - cx) === Math.sign(x - cx) || px === cx);
      }
    }
    G.setMap('plain');
  });
});

// ---------------------------------------------------------------- names and texts
group('names', () => {
  check('cleanNick: letters, digits, space and _.\'- only, 16 at most', () => {
    assert.equal(G.cleanNick("O'Neil-Smith_2.0"), "O'Neil-Smith_2.0");
    assert.equal(G.cleanNick('<b>Al</b>'), 'bAlb');
    assert.equal(G.cleanNick('  Ana   Maria\t\n'), 'Ana Maria');
    assert.equal(G.cleanNick('Ζήνων ο Κιτιεύς'), 'Ζήνων ο Κιτιεύς');
    assert.equal(G.cleanNick('Kim 🙂 Lee!'), 'Kim Lee');
    assert.equal(G.cleanNick('abcdefghijklmnopqrstuvwxyz'), 'abcdefghijklmnop');
    assert.equal(G.cleanNick('a'.repeat(15) + '  b'), 'a'.repeat(15) + ' ');
    assert.equal(G.cleanNick('a;b,c"d`e$f'), 'abcdef');
    for (const v of [null, undefined, 42, {}, ['x']]) assert.equal(G.cleanNick(v), '');
    assert.equal(G.cleanNick('   '), '');
  });
  check('armyAdj: numbered only when the new modes field several armies of one nation', () => {
    const mk = facs => facs.map((faction, id) => ({ id, faction }));
    set('KIND', 'classic'); let A = mk(['macedon', 'macedon']); set('ARMIES', A);
    assert.deepEqual(A.map(G.armyAdj), ['Macedonian', 'Macedonian']);
    set('KIND', 'team'); A = mk(['macedon', 'persia', 'macedon', 'athens', 'macedon']); set('ARMIES', A);
    assert.deepEqual(A.map(G.armyAdj), ['Macedonian 1', 'Persian', 'Macedonian 2', 'Athenian', 'Macedonian 3']);
    for (const f of NATIONS) { set('ARMIES', mk([f])); assert.equal(G.armyAdj(G.ARMIES[0]), FACTIONS[f].adj); }
    set('KIND', 'classic'); set('ARMIES', []);
  });
  check('pl: singular and plural', () => {
    assert.equal(G.pl(1, 'point'), '1 point');
    assert.equal(G.pl(2, 'point'), '2 points');
    assert.equal(G.pl(0, 'unit'), '0 units');
    assert.equal(G.pl(1, 'man', 'men'), '1 man');
    assert.equal(G.pl(3, 'man', 'men'), '3 men');
    assert.equal(G.pl(1500, 'man', 'men'), (1500).toLocaleString() + ' men');
    assert.equal(G.pl('1', 'army', 'armies'), '1 armies', 'the count must be a number to read as one');
  });
});

// ---------------------------------------------------------------- lineups
group('lineups', () => {
  set('prefFaction', 'macedon'); set('prefFoe', 'persia'); set('prefMap', 'river'); set('level', 'major');
  const on = L => L.sl.map((x, i) => x.k !== 'x' ? i : -1).filter(i => i >= 0);
  check('defaultLineup: team, bots and all against all', () => {
    let L = G.defaultLineup('team');
    assert.equal(L.kind, 'team'); assert.equal(L.map, 'river'); assert.equal(L.sw, 0); assert.equal(L.sl.length, 8);
    assert.deepEqual(on(L), [0, 1, 4, 5]);
    assert.deepEqual(L.sl.map(x => x.k), ['h', 'a', 'x', 'x', 'a', 'a', 'x', 'x']);
    assert.deepEqual(L.sl.map(x => x.team), [0, 0, 0, 0, 1, 1, 1, 1]);
    assert.deepEqual([0, 1, 4, 5].map(i => L.sl[i].fac), ['macedon', 'macedon', 'persia', 'persia']);
    L = G.defaultLineup('bots');
    assert.deepEqual(on(L), [0, 4]); assert.equal(L.sl[4].fac, 'persia'); assert.equal(L.sl[4].k, 'a');
    L = G.defaultLineup('ffa');
    assert.equal(L.map, 'crossroads'); assert.deepEqual(on(L), [0, 1, 2, 3]);
    assert.deepEqual(L.sl.map(x => x.team), [0, 1, 2, 3, 4, 5, 6, 7]);
    assert.ok([1, 2, 3].every(i => L.sl[i].fac !== 'macedon'));
    assert.equal(new Set([0, 1, 2, 3].map(i => L.sl[i].fac)).size, 4);
    assert.equal(G.lobbyProblem(L), '');
  });
  check('setLobbySize: every size of every kind, the host keeps its place', () => {
    for (const n of [2, 3, 4, 3, 2]) {
      set('LINEUP', G.defaultLineup('team')); G.setLobbySize(n);
      const L = G.LINEUP, want = [...Array(n).keys(), ...Array.from({ length: n }, (_, i) => 4 + i)];
      assert.deepEqual(on(L), want); assert.equal(L.sl[0].k, 'h');
      for (const i of want.slice(1)) assert.equal(L.sl[i].k, 'a', 'filled by the computer offline');
      assert.equal(G.lobbySize(L), n); assert.equal(G.lobbyProblem(L), '');
    }
    for (const n of [1, 2, 3, 4]) {
      set('LINEUP', G.defaultLineup('bots')); G.setLobbySize(n);
      const L = G.LINEUP;
      assert.deepEqual(on(L), [...Array(n).keys(), ...Array.from({ length: n }, (_, i) => 4 + i)]);
      for (let i = 4; i < 4 + n; i++) assert.deepEqual([L.sl[i].k, L.sl[i].team, L.sl[i].fac], ['a', 1, 'persia']);
      assert.equal(G.lobbySize(L), n);
    }
    for (const n of [3, 4, 5, 6, 7, 8, 3]) {
      set('LINEUP', G.defaultLineup('ffa')); G.setLobbySize(n);
      assert.deepEqual(on(G.LINEUP), [...Array(n).keys()]); assert.equal(G.lobbySize(G.LINEUP), n); assert.equal(G.lobbyProblem(G.LINEUP), '');
    }
    // the host's place is never closed, even when it lies outside the new size
    set('LINEUP', G.defaultLineup('ffa')); G.LINEUP.sl[0].k = 'a'; G.LINEUP.sl[5].k = 'h'; G.setLobbySize(3);
    assert.deepEqual(on(G.LINEUP), [0, 1, 2, 5]);
  });
  check('syncBots: friends share the host\'s nation, one computer army each, same nation and level', () => {
    set('LINEUP', G.defaultLineup('bots'));
    const L = G.LINEUP;
    L.sl[0].fac = 'rome'; L.sl[1].k = 'p'; L.sl[1].fac = 'qin'; L.sl[2].k = 'a';
    L.sl[4].fac = 'india'; L.sl[4].lvl = 'general'; L.sl[7].k = 'a'; L.sl[7].fac = 'athens';
    G.syncBots();
    assert.deepEqual(L.sl.slice(0, 4).map(x => x.fac), ['rome', 'rome', 'rome', 'rome']);
    assert.deepEqual(L.sl.slice(4, 7).map(x => [x.k, x.fac, x.lvl, x.team, x.peer]), Array(3).fill(['a', 'india', 'general', 1, 0]));
    assert.deepEqual([L.sl[7].k, L.sl[7].team, L.sl[7].peer], ['x', 1, 0], 'a fourth computer army for three players is closed');
    // no computer army yet: the menu's foe and level
    set('LINEUP', G.defaultLineup('bots')); G.LINEUP.sl[4].k = 'x'; set('level', 'captain'); G.syncBots();
    assert.deepEqual([G.LINEUP.sl[4].k, G.LINEUP.sl[4].fac, G.LINEUP.sl[4].lvl], ['a', 'persia', 'captain']);
    set('level', 'major');
  });
  check('lobbyProblem: open places, too few armies, a missing team', () => {
    let L = G.defaultLineup('team'); L.sl[1].k = 'o';
    assert.equal(G.lobbyProblem(L), 'Every open place needs a friend, or give it to the computer.');
    L = G.defaultLineup('team'); L.sl[4].k = 'x'; L.sl[5].k = 'x';
    assert.equal(G.lobbyProblem(L), 'Each team needs at least one army.');
    L = G.defaultLineup('team'); L.sl[0].team = 1; L.sl[1].team = 1;
    assert.equal(G.lobbyProblem(L), 'Each team needs at least one army.');
    L = G.defaultLineup('ffa'); L.sl[2].k = 'x'; L.sl[3].k = 'x';
    assert.equal(G.lobbyProblem(L), 'All against all needs at least three armies.');
    L.sl[2].k = 'p'; assert.equal(G.lobbyProblem(L), '');
    assert.equal(G.lobbyProblem(G.defaultLineup('bots')), '');
  });
  check('packSlots/cleanSlots round trip, and rubbish cleaned', () => {
    const sl = [
      { k: 'h', team: 0, fac: 'rome', lvl: 'major', hc: 100, peer: 'p0123456789ab', nm: 'Host' },
      { k: 'p', team: 0, fac: 'qin', lvl: 'major', hc: 90, peer: 'pfedcba987654', nm: "Zoë O'Hara" },
      { k: 'o', team: 0, fac: 'athens', lvl: 'captain', hc: 100, peer: 0, nm: '' },
      { k: 'x', team: 0, fac: 'macedon', lvl: 'major', hc: 100, peer: 0, nm: '' },
      { k: 'a', team: 1, fac: 'vikings', lvl: 'general', hc: 80, peer: 0, nm: '' },
      { k: 'a', team: 1, fac: 'india', lvl: 'captain', hc: 100, peer: 0, nm: '' },
      { k: 'x', team: 1, fac: 'sparta', lvl: 'major', hc: 100, peer: 0, nm: '' },
      { k: 'a', team: 7, fac: 'persia', lvl: 'major', hc: 100, peer: 0, nm: '' },
    ];
    assert.deepEqual(G.cleanSlots(JSON.parse(JSON.stringify(G.packSlots(sl)))), sl);
    // a computer's name is not sent
    const named = sl.map(x => ({ ...x, nm: 'Someone' }));
    assert.deepEqual(G.cleanSlots(G.packSlots(named)).map(x => x.nm), ['Someone', 'Someone', '', '', '', '', '', '']);
    const junk = G.cleanSlots([['q', 99, 'mars', 'god', 55, 'p'.repeat(150), '<x>'], 'no', ['hp', -4, 'rome', 'major', '80', 7, 'Ann!']]);
    assert.equal(junk.length, 8);
    assert.deepEqual(junk[0], { k: 'x', team: 7, fac: 'macedon', lvl: 'major', hc: 100, peer: 'p'.repeat(100), nm: 'x' });
    assert.deepEqual(junk[1], { k: 'x', team: 0, fac: 'macedon', lvl: 'major', hc: 100, peer: 0, nm: '' });
    assert.deepEqual(junk[2], { k: 'x', team: 0, fac: 'rome', lvl: 'major', hc: 80, peer: 0, nm: 'Ann' });
    assert.deepEqual(G.cleanSlots(null).map(x => x.k), Array(8).fill('x'));
  });
});

// issue 20 (D5): who wins when the clock runs out, and the credit for enemy men routed or killed
group('clock', () => {
  const P = G.clockPick, c = (team, sc, share, hit) => ({ team, sc, share, hit });
  check('clockPick: points first, then share, then enemy men routed or killed; a full tie is a draw', () => {
    assert.equal(P([c(0, 10, 0.2, 0), c(1, 5, 0.9, 500)], false), 0);
    assert.equal(P([c(0, 0, 0.6, 0), c(1, 0, 0.7, 0)], false), 1);
    assert.equal(P([c(0, 0, 0.7, 100), c(1, 0, 0.7, 300)], false), 1);
    assert.equal(P([c(0, 0, 0.7, 100), c(1, 0, 0.7, 100)], false), -1);
    assert.equal(P([c(3, 0, 0.1, 0)], true), 3);
    assert.equal(P([], true), -1);
  });
  check('clockPick, all against all: an army that never fought ranks below every army that did', () => {
    assert.equal(P([c(0, 0, 1, 0), c(1, 0, 0.4, 250), c(2, 0, 0.5, 20)], true), 2);
    assert.equal(P([c(0, 0, 1, 0), c(1, 0, 0.9, 0)], true), 0);   // nobody fought: share decides
    assert.equal(P([c(0, 0, 1, 0), c(1, 0, 1, 0)], true), -1);
    assert.equal(P([c(0, 0, 1, 0), c(1, 0, 0.4, 250)], false), 0);   // team battles: share alone
    assert.equal(P([c(0, 12, 1, 0), c(1, 4, 0.4, 250)], true), 0);   // points still come first
  });
  check('menu defaults: objectives off in Classic, on in the new modes; rulesN takes them', () => {
    assert.equal(G.pref.obj, false);
    assert.equal(G.pref.objN, true);
    E('rulesN()');
    assert.equal(G.rules.obj, true);
    E('rulesFor("mac")');
    assert.equal(G.rules.obj, false);
  });
  check('clockWinner in a battle of four: the waiting army loses to one that fought; credit goes to the striker', () => {
    E(`KIND = 'ffa'; rules = { obj: false, clock: 8, hc: { mac: 100, per: 100 }, x: 0, fl: 0 }`);
    const L = lineup('ffa', [[0, 'a', 0, 'athens'], [1, 'a', 1, 'rome'], [2, 'a', 2, 'persia'], [3, 'a', 3, 'qin']], 'crossroads');
    globalThis.__unitV = L;
    E(`setField('crossroads', 4); (() => { const A = buildArmies(globalThis.__unitV, -1); setupBattleN(A, A.map(a => defaultSpec(a))); })()`);
    assert.deepEqual(G.stats.hit, [0, 0, 0, 0]);
    // a Roman unit cuts down 3 Persians: Rome is credited, a blow from its own army is not
    E(`(() => { const a = regs.find(r => r.army === 1), b = regs.find(r => r.army === 2 && !r.hero); hurt(b, b.t.hp * 3 + 0.1, a); hurt(b, b.t.hp * 2, regs.find(r => r.army === 2 && r !== b)); })()`);
    assert.deepEqual(G.stats.hit, [0, 3, 0, 0]);
    assert.deepEqual(G.stats.lost, [0, 0, 5, 0]);
    // its rout credits the men it had left to Rome
    const left = E(`(() => { const b = regs.find(r => r.army === 2 && !r.hero && r.n < r.n0); const n = b.n; breakUnit(b); return n; })()`);
    assert.equal(G.stats.hit[1], 3 + left);
    // Athens never fought and keeps every man; Rome and Persia lost some: Rome wins, Athens does not
    E(`for (const r of regs) if (r.army >= 1) r.n = Math.ceil(r.n * 0.6)`);
    assert.equal(E('clockWinner(new Set([0, 1, 2, 3]))'), 1);
    // with Classic's rule (nobody's credit counted) the untouched army would have won
    E(`KIND = 'team'`);
    assert.equal(E('clockWinner(new Set([0, 1, 2, 3]))'), 0);
    E(`KIND = 'ffa'`);
  });
  check('the clock runs in the new modes without objectives, and not in Classic', () => {
    E(`obj = null; KIND = 'ffa'`); assert.equal(E('clockOn()'), true);
    E(`KIND = 'classic'`); assert.equal(E('clockOn()'), false);
  });
});

// D8 (issue 23): in all against all each computer army picks a main enemy (share of men still fighting, or the score lead
// with objectives on, divided by the distance between the armies' centres; only armies its team sees) every 10 s, and its
// units prefer that army's units within 1.5 times the nearest enemy's distance; a choice less than 1.1 times better than the
// second is none (the units fight the nearest)
group('mainFoe', () => {
  const ffa4 = () => {
    E(`KIND = 'ffa'; rules = { obj: false, clock: 8, hc: { mac: 100, per: 100 }, x: 0, fl: 0 }; obj = null; time = 30`);
    globalThis.__unitV = lineup('ffa', [[0, 'a', 0, 'macedon'], [1, 'a', 1, 'macedon'], [2, 'a', 2, 'macedon'], [3, 'a', 3, 'macedon']], 'crossroads');
    E(`setField('crossroads', 4); (() => { const A = buildArmies(globalThis.__unitV, -1); setupBattleN(A, A.map(a => defaultSpec(a))); })(); time = 30`);
  };
  // the rule computed here from the units' positions, independently of the game's pickMain
  const expect = (a, score) => E(`(() => {
    const c = i => { const u = regs.filter(r => r.army === i && r.alive && !r.flee && !r.wait); return [u.reduce((s, r) => s + r.x, 0) / u.length, u.reduce((s, r) => s + r.y, 0) / u.length]; };
    const sc = ${JSON.stringify(score || null)}, me = c(${a});
    let best = -1, bv = -1, v2 = -1;
    for (const B of ARMIES) {
      if (B.id === ${a}) continue;
      const [n, n0] = strength(B.id), [x, y] = c(B.id), low = sc ? Math.min(...ARMIES.filter(o => o.id !== ${a}).map(o => sc[o.team])) : 0;
      const v = ((sc ? sc[B.team] - low : 0) + n / n0) / Math.hypot(x - me[0], y - me[1]);
      if (v > bv) { v2 = bv; bv = v; best = B.id; } else if (v > v2) v2 = v;
    }
    return bv >= v2 * 1.1 ? best : -1;   // only a clear choice: the best at least 1.1 times the second
  })()`);
  const nearestArmy = a => E(`(() => {
    const c = i => { const u = regs.filter(r => r.army === i && r.alive && !r.flee); return [u.reduce((s, r) => s + r.x, 0) / u.length, u.reduce((s, r) => s + r.y, 0) / u.length]; };
    const me = c(${a}); return ARMIES.filter(B => B.id !== ${a}).map(B => [Math.hypot(c(B.id)[0] - me[0], c(B.id)[1] - me[1]), B.id]).sort((p, q) => p[0] - q[0])[0][1];
  })()`);
  check('identical armies at full strength: two neighbours equally near, no clear choice, so no main enemy', () => {
    ffa4();
    assert.equal(E('mainEnemy(ARMIES[0])'), -1);
    assert.equal(expect(0), -1);
  });
  check('an army that keeps more of its men than the others is the main enemy', () => {
    ffa4();
    const near = nearestArmy(0);
    E(`for (const r of regs) if (r.army !== 0 && r.army !== ${near}) r.n = Math.max(1, Math.round(r.n0 * 0.5))`);
    assert.equal(E('mainEnemy(ARMIES[0])'), near); assert.equal(expect(0), near);
  });
  check('a nearer army worn down to a fifth gives way to a stronger one further off, by share / distance', () => {
    ffa4();
    const near = nearestArmy(0);
    E(`for (const r of regs) if (r.army === ${near}) r.n = Math.max(1, Math.round(r.n0 * 0.2))`);
    const m = E('mainEnemy(ARMIES[0])');
    assert.equal(m, expect(0));
    assert.notEqual(m, near);
  });
  check('the choice is kept for 10 s of battle time, then made again', () => {
    ffa4();
    const near = nearestArmy(0);
    E(`for (const r of regs) if (r.army !== 0 && r.army !== ${near}) r.n = Math.max(1, Math.round(r.n0 * 0.5))`);
    const m = E('mainEnemy(ARMIES[0])');
    assert.equal(m, near);
    E(`for (const r of regs) if (r.army === ${m}) r.n = 1`);
    E('time = 39.9'); assert.equal(E('mainEnemy(ARMIES[0])'), m);
    E('time = 40'); const m2 = E('mainEnemy(ARMIES[0])');
    assert.notEqual(m2, m); assert.ok(m2 >= 0); assert.equal(m2, expect(0));
  });
  check('with objectives on, a score lead counts first: the far leader is the main enemy', () => {
    ffa4();
    const near = nearestArmy(0);
    const far = E(`ARMIES.filter(B => B.id !== 0 && B.id !== ${near})[0].id`);
    const score = [0, 0, 0, 0]; score[E(`ARMIES[${far}].team`)] = 3;
    globalThis.__unitV = score;
    E(`obj = { score: globalThis.__unitV.slice(), points: [], camps: [] }`);
    const m = E('mainEnemy(ARMIES[0])');
    E('obj = null');
    assert.equal(m, far); assert.equal(m, expect(0, score));
  });
  check('with fog, an army the team does not see is never the main enemy', () => {
    ffa4();
    const near = nearestArmy(0);
    E(`rules.x = 2; for (const r of regs) r.seenBy = r.army === ${near} ? 0 : 0xff`);
    const m = E('mainEnemy(ARMIES[0])');
    E(`rules.x = 0; for (const r of regs) delete r.seenBy`);
    assert.ok(m >= 0); assert.notEqual(m, near);
  });
  check('units prefer the main enemy within 1.5 times the nearest enemy, else the nearest', () => {
    ffa4();
    // army 0's unit u; every other enemy far away; an enemy of army 1 at 100, one of the main enemy (army 2) at 140, then 160
    E(`(() => {
      const u = regs.find(r => r.army === 0 && !r.hero), e = regs.find(r => r.army === 1 && !r.hero), m = regs.find(r => r.army === 2 && !r.hero);
      for (const r of regs) if (r.army !== 0) { r.x = 5000 + r.id; r.y = 5000; }
      e.x = u.x + 100; e.y = u.y; m.x = u.x - 140; m.y = u.y;
      mainFoe.set(ARMIES[0], { t: time + 10, id: 2 });
      globalThis.__unitV = [u.id, e.id, m.id];
    })()`);
    const [u, e, m] = globalThis.__unitV;
    assert.equal(E(`aiFoe(regs.find(r => r.id === ${u}), 5000, o => !o.flee).id`), m);
    E(`(() => { const u = regs.find(r => r.id === ${u}); regs.find(r => r.id === ${m}).x = u.x - 160; })()`);
    assert.equal(E(`aiFoe(regs.find(r => r.id === ${u}), 5000, o => !o.flee).id`), e);
    // the filter still applies to the main enemy's units
    E(`(() => { const u = regs.find(r => r.id === ${u}); const m = regs.find(r => r.id === ${m}); m.x = u.x - 140; m.flee = true; })()`);
    assert.equal(E(`aiFoe(regs.find(r => r.id === ${u}), 5000, o => !o.flee).id`), e);
  });
  check('team battles and Classic keep the nearest enemy: no main enemy outside all against all', () => {
    ffa4();
    E(`KIND = 'team'; mainFoe.delete(ARMIES[0])`);
    assert.equal(E('mainEnemy(ARMIES[0])'), -1);
    const [a, b] = E(`(() => { const u = regs.find(r => r.army === 0 && !r.hero); return [aiFoe(u, 5000, o => !o.flee).id, nearestEnemy(u, 5000, o => !o.flee).id]; })()`);
    assert.equal(a, b);
    E(`KIND = 'classic'`); assert.equal(E('mainEnemy(ARMIES[0])'), -1);
    E(`KIND = 'ffa'`);
  });
});

// issue 81: under fog an infantry unit of all against all with no enemy seen in its lane marches ahead in it
group('laneAhead', () => {
  const ffa6 = x => {
    E(`KIND = 'ffa'; rules = { obj: false, clock: 8, hc: { mac: 100, per: 100 }, x: ${x}, fl: 0 }; obj = null; time = 30`);
    globalThis.__unitV = lineup('ffa', [0, 1, 2, 3, 4, 5].map(i => [i, 'a', i, 'macedon']), 'crossroads');
    E(`setField('crossroads', 6); (() => { const A = buildArmies(globalThis.__unitV, -1); setupBattleN(A, A.map(a => defaultSpec(a))); })(); time = 30`);
  };
  // a phalanx of army 0; every enemy inside its lane (450 to either side) hidden from its team, the rest seen
  const pick = `regs.find(r => r.army === 0 && r.type === 'phalanx')`;
  const hideLane = () => E(`(() => { const u = ${pick}, [rx, ry] = ARMIES[0].rgt;
    for (const o of regs) if (o.team !== u.team) o.seenBy = Math.abs((o.x - u.x) * rx + (o.y - u.y) * ry) < 450 ? 0 : 255; })()`);
  check('with fog, a point 400 ahead inside the field: marches there, facing the army\'s way', () => {
    ffa6(3);
    const [ok, dx, dy, f, face] = E(`(() => { const u = ${pick}, A = ARMIES[0]; u.x = WORLD.w / 2 - A.fwd[0] * 600; u.y = WORLD.h / 2 - A.fwd[1] * 600;
      const ok = laneAhead(u, A.fwd[0], A.fwd[1], A.facing); return [ok, u.tx - u.x, u.ty - u.y, u.tfacing, A.facing]; })()`);
    assert.equal(ok, true);
    const [fx, fy] = E('ARMIES[0].fwd');
    assert.ok(Math.abs(dx - fx * 400) < 1e-9 && Math.abs(dy - fy * 400) < 1e-9);
    assert.equal(f, face);
  });
  check('the point ahead within 200 of the edge, fog lifted, no fog or not all against all: false, nothing set', () => {
    ffa6(3);
    const edge = E(`(() => { const u = ${pick}, A = ARMIES[0]; u.x = 250; u.y = 250; u.tx = 1; return [laneAhead(u, -1, 0, 0), u.tx]; })()`);
    assert.deepEqual(edge, [false, 1]);
    const mid = `(() => { const u = ${pick}, A = ARMIES[0]; u.x = WORLD.w / 2; u.y = WORLD.h / 2; u.tx = 1; return [laneAhead(u, A.fwd[0], A.fwd[1], A.facing), u.tx]; })()`;
    E('time = 180'); assert.deepEqual(E(mid), [false, 1]);
    ffa6(1); assert.deepEqual(E(mid), [false, 1]);
    ffa6(3); E(`KIND = 'team'`); assert.deepEqual(E(mid), [false, 1]);
    E(`KIND = 'ffa'`);
  });
  check('aiThink: under fog no enemy seen in the lane, the unit marches ahead with no target; without fog it takes one', () => {
    ffa6(3); hideLane();
    const [tg, dx, dy] = E(`(() => { const u = ${pick}; aiThink(u); return [u.target ? u.target.id : null, u.tx - u.x, u.ty - u.y]; })()`);
    const [fx, fy] = E('ARMIES[0].fwd');
    assert.equal(tg, null);
    assert.ok(Math.abs(dx - fx * 400) < 1e-9 && Math.abs(dy - fy * 400) < 1e-9);
    ffa6(1);
    assert.notEqual(E(`(() => { const u = ${pick}; aiThink(u); return u.target ? u.target.id : null; })()`), null);
  });
});

// issue 118: the Woods battlefield and its forest helpers
group('woods', () => {
  const cav = { t: { cav: true, range: 0 } }, inf = { t: { brace: true, range: 200 } };
  check('MAPS.woods: two woods on the wings (issue 126: none in the centre), mirrored through the centre; no other map has any; scaled on the large field', () => {
    const Wd = MAPS.woods.woods;
    assert.equal(Wd.length, 2, 'patches: ' + Wd.length);
    for (const k of Wd) assert.ok(Wd.some(o => o.x === 3200 - k.x && o.y === 2000 - k.y && o.rx === k.rx), 'mirrored: ' + k.x);
    for (const id of ['plain', 'river', 'hills', 'crossroads']) assert.equal(MAPS[id].woods, undefined, id);
    for (const n of [3, 4, 8]) { G.setField('crossroads', n); assert.equal(G.MAP.woods, undefined); assert.equal(G.woodIdx(G.WORLD.w / 2, G.WORLD.h / 2), -1); }
    G.setField('woods', 6);
    assert.deepEqual(G.MAP.woods, Wd.map(k => ({ x: k.x * 1.5, y: k.y * 1.5, rx: k.rx * 1.5, ry: k.ry * 1.5 })));
    assert.equal(G.woodIdx(510, 1500), 0); assert.equal(G.woodIdx(2400, 1500), -1); assert.equal(G.woodIdx(1600, 1000), -1);
    G.setMap('woods'); assert.equal(G.mapId, 'woods'); assert.equal(G.MAP, MAPS.woods);
  });
  check('woodIdx, inWood, pikeWall: inside and outside each wood', () => {
    G.setMap('woods');
    assert.equal(G.woodIdx(340, 1000), 0); assert.equal(G.woodIdx(1600, 1000), -1); assert.equal(G.woodIdx(3200 - 340, 1000), 1);
    assert.equal(G.woodIdx(340 + 249, 1000), 0); assert.equal(G.woodIdx(340 + 251, 1000), -1); assert.equal(G.woodIdx(340, 1000 + 151), -1);
    assert.equal(G.woodIdx(1600, 400), -1);
    assert.equal(G.inWood({ x: 340, y: 1000 }), true); assert.equal(G.inWood({ x: 340, y: 1500 }), false);
    assert.equal(G.pikeWall({ ...inf, x: 340, y: 1000 }), false); assert.equal(G.pikeWall({ ...inf, x: 340, y: 1500 }), true);
    G.setMap('plain'); assert.equal(G.woodIdx(340, 1000), -1); assert.equal(G.pikeWall({ ...inf, x: 340, y: 1000 }), true);
  });
  check('terrainSpeed: 0.7 on foot, 0.5 on horse or chariot in a wood, 1 outside', () => {
    set('rules', { obj: false, clock: 12, hc: { mac: 100, per: 100 }, x: 0, fl: 0 }); set('time', 0);
    G.setMap('woods');
    assert.equal(G.terrainSpeed(340, 1000, 0, 1), 0.7); assert.equal(G.terrainSpeed(340, 1000, 0, 1, true), 0.5);
    assert.equal(G.terrainSpeed(340, 600, 0, 1, true), 1); assert.equal(G.terrainSpeed(1600, 1000, 0, 1, true), 1, 'no wood in the centre');
    G.setMap('plain'); assert.equal(G.terrainSpeed(340, 1000, 0, 1, true), 1);
  });
  check('rangeOf and rangeTo: half the range out of a wood and into one', () => {
    G.setMap('woods');
    const a = { t: { range: 200 }, x: 340, y: 600 }, b = { t: { range: 200 }, x: 340, y: 1000 };
    assert.equal(G.rangeOf(a), 200); assert.equal(G.rangeOf(b), 100);
    assert.equal(G.rangeTo(a, b), 100); assert.equal(G.rangeTo(b, a), 100); assert.equal(G.rangeTo(b, b), 50); assert.equal(G.rangeTo(a, { x: 340, y: 700 }), 200);
    G.setMap('plain'); assert.equal(G.rangeTo(b, a), 200);
  });
  check('sightCan: a unit in a wood is seen within 250 from outside it, as usual from inside the same wood', () => {
    G.setMap('woods');
    const e = { x: 340, y: 1000 };
    assert.equal(G.sightCan({ x: 340, y: 1249 }, e), true); assert.equal(G.sightCan({ x: 340, y: 1260 }, e), false);
    assert.equal(G.sightCan({ x: 540, y: 1000 }, e), true); assert.equal(G.sightCan({ x: 340, y: 1000 }, { x: 340, y: 1400 }), true);
    assert.equal(G.sightCan({ x: 340, y: 1000 }, { x: 900, y: 1000 }), true, 'out of a wood the sight is as usual');
    G.setMap('plain'); assert.equal(G.sightCan({ x: 340, y: 1260 }, e), true);
  });
  check('woodSkirt: horse heading through a wood goes round it; nothing when the way is clear, the goal or the unit is in a wood', () => {
    G.setMap('woods');
    const r = { ...cav, x: 2860, y: 1500 };
    const p = G.woodSkirt(r, 2760, 500);
    assert.ok(p && G.woodIdx(p[0], p[1]) === -1, 'a point outside the wood: ' + p);
    assert.ok(Math.abs(p[1] - 1000) < 80 && Math.abs(p[0] - 2860) > 250, 'beside the wood: ' + p);
    assert.equal(G.woodSkirt(r, 2000, 1500), null); assert.equal(G.woodSkirt(r, 2860, 1000), null);
    assert.equal(G.woodSkirt({ ...cav, x: 2860, y: 1000 }, 2860, 300), null);
    assert.equal(G.woodSkirt({ ...cav, x: 1600, y: 1500 }, 1700, 500), null, 'no wood in the centre');
  });
  check('deploy zones clear of woods, with and without a forward camp: Classic, team battles, Friends vs computer, all against all of 3 to 8', () => {
    const fwd = { st: { k: 'fwd' } };
    const clear = (Z, what) => {
      if (Z.shape === 'circle') { for (let a = 0; a < 24; a++) for (const q of [0, 0.5, 1]) assert.equal(G.woodIdx(Z.cx + Math.cos(a / 24 * 7) * Z.r * q, Z.cy + Math.sin(a / 24 * 7) * Z.r * q), -1, what); }
      else for (let x = Z.x0; x <= Z.x1; x += (Z.x1 - Z.x0) / 20) for (const y of [Z.y0, (Z.y0 + Z.y1) / 2, Z.y1]) assert.equal(G.woodIdx(x, y), -1, what);
    };
    const units = (side, what) => { for (const u of G.layoutArmy(side, { ...G.defaultSpec(side), ...fwd })) assert.equal(G.woodIdx(u.x, u.y), -1, what + ' unit at ' + u.x + ',' + u.y); };
    G.setMap('woods');
    for (const side of ['mac', 'per']) {
      clear(G.ZONES[side], side); const Z = G.zoneFor(side, fwd); clear(Z, side + ' forward camp'); units(side, side + ' forward camp');
      assert.ok(Z.y1 - Z.y0 > G.ZONES[side].y1 - G.ZONES[side].y0 + 40, 'the forward camp still reaches forward: ' + (Z.y1 - Z.y0));
    }
    G.setMap('plain'); assert.equal(G.zoneFor('mac', fwd).y0, G.ZONES.mac.y0 - 150, 'other maps: 150 as before');
    const Ls = [];
    for (const [a, b] of [[1, 1], [2, 2], [3, 3], [4, 4], [4, 3]]) { const L = teams(a, b, 'macedon'); L.map = 'woods'; Ls.push(L); }
    for (const [a, b] of [[1, 1], [2, 2], [4, 4]]) { const L = teams(a, b, ['persia', 'rome'], 'bots'); L.map = 'woods'; Ls.push(L); }
    for (let n = 3; n <= 8; n++) { const L = ffa(n, NATIONS); L.map = 'woods'; Ls.push(L); }
    for (const L of Ls) {
      const n = L.sl.filter(x => x.k !== 'x').length;
      G.setField('woods', n);
      for (const A of G.buildArmies(L, -1)) {
        const what = L.kind + n + ' army ' + A.id;
        clear(A.zone, what); clear(G.zoneFor(A, fwd), what + ' forward camp'); units(A, what + ' forward camp');
      }
    }
    G.setMap('plain');
  });
});

const s = ((Date.now() - t0) / 1000).toFixed(1);
console.log('Unit tests of the game\'s pure helpers (tests/unit-game.mjs)');
for (const [name, p, f] of groups) console.log(`  ${f ? 'FAILED' : 'passed'}  ${name.padEnd(9)} ${p} checks passed${f ? ', ' + f + ' failed' : ''}`);
console.log(`${failed ? 'FAILED' : 'All passed'}: ${passed} checks passed, ${failed} failed, ${s} s`);
process.exit(failed ? 1 : 0);
