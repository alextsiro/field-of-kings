// npm run test:e2e: the browser tests against the built page on this computer (Playwright).
//   node tests/e2e.mjs                 every group below
//   node tests/e2e.mjs solo input      only the groups named
//   --browsers=chromium,firefox        only these browsers (default: all three where the group uses them)
//   --port=8790                        the local server's port (another when several runs share a computer)
// Groups (Phase 1, solo play):
//   solo     T6.1 solo part: every mode (Classic, Team battle, Friends vs computer, All against all, the lesson) from the
//            menu through muster and deploy to the end screen and back to the menu, with no script errors; all browsers
//   input    T6.2: right-click and right-drag, wheel, Ctrl + wheel, Space, Alt-click, Shift + 1 and 1, double-click; all browsers
//   storage  T6.4: saved menu choices with storage allowed, blocked and full; all browsers
//   touch    T6.5: a touch-only phone, 375 x 812, gets the notice; Chromium and WebKit (Firefox cannot pretend to be a phone)
//   tablet   issue 26: a solo battle from the menu to the end screen by touch only on a tablet, 800 x 1100 and 1024 x 768;
//            44 px touch targets; Chromium (drags by CDP touch events) and WebKit (drags by touch PointerEvents)
//   refresh  T6.3: screens of 30, 60 and 144 frames a second: same battle speed and camera speed; Chromium
//   find     issue 29: Find a game on the menu with GET /lobbies answered by the test: entries of this build only, a
//            filtered name, refresh and stop, a hidden tab asks nothing, resting, an unreadable list, a name first, Close
//   about    the About dialog says what the site counts (issue 30), fits at 1366 x 768 and 820 x 600, the page sends one POST /v per load and asks
//            nothing but its own site, and plays the same when /v fails; Chromium
//   battles  issue 130: one POST /b when a battle starts and one at its end screen (solo Classic to the end, a rematch,
//            team, Friends vs computer and all against all left early, the lesson and a challenge conceded), none on a
//            friend's page, none offline and none queued for later, and a battle plays the same when /b fails; Chromium
//   menu, muster, orders, endscreen, lesson   issue 6: every menu choice and the lineup editor; muster and deploy; every
//            order, key, group and the minimap in battle; concede, report, Rematch, Change your army, Main menu; the lesson
//            by mouse and keys; window-less Chromium only (skipped with --browsers= without chromium), about 1 minute
//   aboutpage  issue 131: /about, the page for strangers: no error and nothing too wide at 1366 x 768, 820 x 600 and a
//            phone, its six pictures, its text, the game page's content policy, only its own site asked; Play leads to the menu
//   offline  issue 117: the app's manifest and service worker; with the network off the kept page starts and a solo
//            battle plays; a new build served on the same address is shown at the next online start; window-less Chromium
//   challenges  issue 119: each challenge from the menu to its end screen, Try again, a concession, Main menu; Chromium only
//   perf     T3.1 to T3.6: speed of drawing and of loading; a real window (opens windows on the screen): Edge on Windows,
//            Playwright's Chromium elsewhere (Linux without a screen: xvfb-run -a node tests/e2e.mjs perf)
// PERF_REPORT_ONLY=1 (CI on Linux, never on Windows): the speed targets of T3.1 to T3.5, T3.6's load times and T6.3's
// camera speed (frames from a timer on a loaded runner arrive late and unevenly) are reported without failing the run;
// T6.3's battle speed, T3.2's switch to dots, T3.4's panel overlaps and T3.6's bytes still count.
// Numbers go to tests/out/e2e.json; the ones that count are copied into tests/RESULTS.md by hand.
import { startSite, newGamePage, gotoGame, pageHealth, toBattle, finishBattle, measureFrames, bigBattle, zoomOnMelee,
  BROWSERS, writeOut, reporter, launchWindowed, windowedName, PERF_SOFT } from './e2e/lib.mjs';
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { build } from '../build.mjs';
const SITE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const groups = args.filter(a => !a.startsWith('--'));
const want = g => !groups.length || groups.includes(g);
const bArg = (args.find(a => a.startsWith('--browsers=')) || '').split('=')[1];
const browsersFor = all => all.filter(b => !bArg || bArg.split(',').includes(b));
const R = reporter(), out = { date: new Date().toISOString() };
const t0 = Date.now();
// A browser that will not start (on this computer Windows' Smart App Control blocks Playwright's unsigned Firefox build)
// counts as a failure, once per browser, and the run goes on with the others.
const noStart = new Set();
async function launch(name) {
  if (noStart.has(name)) return null;
  try { return await BROWSERS[name].launch(); }
  catch (e) { noStart.add(name); R.check(false, `${name} does not start: ${e.message.split('\n')[0]}`); console.log(''); return null; }
}
const site = await startSite(Number((args.find(a => a.startsWith('--port=')) || '=8790').split('=')[1]));
out.version = site.version;
console.log(`Built page ${site.version}, served at ${site.url}\n`);

// ---------- T6.1 solo part: every mode to the end screen ----------
if (want('solo')) {
  out.solo = {};
  for (const name of browsersFor(['chromium', 'firefox', 'webkit'])) {
    console.log(`T6.1 every mode, solo, ${name}`);
    const browser = await launch(name); if (!browser) continue;
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const { page, errors } = await newGamePage(context, site.url);
    out.solo[name] = {};
    for (const kind of ['classic', 'team', 'bots', 'ffa', 'lesson']) {
      const s = Date.now();
      try {
        await page.click('#menuBtn', { timeout: 1000 }).catch(() => {});   // back to the menu after the previous battle
        await page.waitForSelector('#intro:not(.hidden)', { timeout: 10000 });
        await toBattle(page, kind);
        const armies = await page.evaluate(() => ARMIES.length);
        // the lesson waits for each of its six steps (the enemy holds still until the charge): complete them in order
        const steps = kind !== 'lesson' ? null : await page.evaluate(() => { const seen = []; for (const s of TUT_STEPS) { seen.push(s.k); tutEvent(s.k); } return { seen, done: tut.done }; });
        if (steps) R.check(steps.done, `lesson: steps ${steps.seen.join(', ')} completed`);
        const r = await finishBattle(page);
        await page.waitForSelector('#end:not(.hidden)', { timeout: 20000 });
        const report = await page.evaluate(() => (document.getElementById('endReport') || {}).textContent || '');
        const h = await pageHealth(page);
        await page.click('#menuBtn');
        const back = await page.waitForSelector('#intro:not(.hidden)', { timeout: 10000 }).then(() => true, () => false);
        const ok = r.over && !errors.length && !h.errors && !h.errorBox && back;
        out.solo[name][kind] = { armies, battleTime: Math.round(r.time), winner: r.winner, report: report.length, errors: errors.slice(), real: Date.now() - s };
        R.check(ok, `${kind}: ${armies} armies, battle of ${Math.round(r.time)} s to the end screen` +
          (kind === 'lesson' ? '' : `, battle report ${report.length ? 'shown' : 'MISSING'}`) + `, back to the menu` +
          (errors.length || h.errors ? `; errors: ${errors.concat(h.lastError || []).join(' | ')}` : ', no errors'));
        if (kind !== 'lesson' && !report.length) R.check(false, `${kind}: battle report on the end screen`);
      } catch (e) {
        R.check(false, `${kind}: ${e.message.split('\n')[0]}`);
        await gotoGame(page, site.url).catch(() => {});
      }
      errors.length = 0;
    }
    await browser.close();
    console.log('');
  }
}

// ---------- T6.2 input ----------
if (want('input')) {
  out.input = {};
  for (const name of browsersFor(['chromium', 'firefox', 'webkit'])) {
    console.log(`T6.2 mouse and keys, ${name}`);
    const browser = await launch(name); if (!browser) continue;
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const { page, errors } = await newGamePage(context, site.url);
    const res = out.input[name] = {};
    try {
      await toBattle(page, 'classic');
      await page.evaluate(() => { paused = true; });
      // the last event of a kind, and whether the game stopped the browser's own action for it
      const last = t => page.evaluate(t => { const e = window.__ev.filter(e => e.type === t).pop(); return e ? { prevented: e.defaultPrevented, ctrl: e.ctrlKey } : null; }, t);
      const unitScreen = () => page.evaluate(() => {
        const mineU = regs.filter(r => r.alive && mine(r) && !r.wait);
        const u = mineU.find(r => r.type === mineU[0].type);
        cam.x = flipped() ? WORLD.w - u.x : u.x; cam.y = flipped() ? WORLD.h - u.y : u.y; cam.z = 1.2; clampCam();
        const [sx, sy] = toScreen(u.x, u.y);
        return { id: u.id, type: u.type, sx, sy, x: u.x, y: u.y };
      });

      // right-click: the selected unit is ordered to the spot, and no browser menu
      const u = await unitScreen();
      await page.evaluate(id => { selected.clear(); selected.add(byId.get(id)); }, u.id);
      await page.mouse.click(u.sx, u.sy - 120, { button: 'right' });
      const moved = await page.evaluate(id => { const r = byId.get(id); return Math.hypot(r.tx - r.x, r.ty - r.y); }, u.id);
      const cm = await last('contextmenu');
      res.rightClick = { moved, prevented: cm?.prevented };
      R.check(moved > 40 && cm?.prevented, `right-click orders the unit ${Math.round(moved)} away; browser menu ${cm?.prevented ? 'stopped' : 'NOT stopped'}`);

      // right-drag: three units form a line along the drag
      const ids = await page.evaluate(() => { selected.clear(); const a = regs.filter(r => r.alive && mine(r) && !r.wait).slice(0, 3); a.forEach(r => selected.add(r)); return a.map(r => r.id); });
      await page.mouse.move(u.sx - 150, u.sy - 200); await page.mouse.down({ button: 'right' });
      await page.mouse.move(u.sx + 150, u.sy - 200, { steps: 12 }); await page.mouse.up({ button: 'right' });
      // the game forms the line at the press point, facing the drag direction (here: to the right of the screen)
      const line = await page.evaluate(ids => ids.map(id => { const r = byId.get(id); return [Math.round(r.tx), Math.round(r.ty), r.tfacing]; }), ids);
      let spread = 0; for (const a of line) for (const b of line) spread = Math.max(spread, Math.hypot(a[0] - b[0], a[1] - b[1]));
      const faceDeg = Math.round((line[0][2] || 0) * 180 / Math.PI);
      res.rightDrag = { line, spread, faceDeg };
      R.check(spread > 60 && Math.abs(faceDeg) < 10 && (await last('contextmenu'))?.prevented,
        `right-drag lines up ${ids.length} units ${Math.round(spread)} long, facing the drag (${faceDeg}°)`);

      // wheel zooms the battle, not the page
      await page.mouse.move(640, 400);
      const z0 = await page.evaluate(() => cam.z);
      await page.mouse.wheel(0, 300); await page.waitForTimeout(100);
      const z1 = await page.evaluate(() => cam.z), w = await last('wheel'), scrolled = await page.evaluate(() => scrollY || document.scrollingElement.scrollTop);
      res.wheel = { z0, z1, prevented: w?.prevented, scrolled };
      R.check(z1 !== z0 && w?.prevented && !scrolled, `wheel zooms ${z0.toFixed(2)} to ${z1.toFixed(2)}; page does not scroll`);

      // Ctrl + wheel: the browser must not zoom the page
      await page.keyboard.down('Control'); await page.mouse.wheel(0, -300); await page.keyboard.up('Control'); await page.waitForTimeout(100);
      const cw = await last('wheel'), scale = await page.evaluate(() => window.visualViewport ? visualViewport.scale : 1);
      res.ctrlWheel = { prevented: cw?.prevented, ctrl: cw?.ctrl, scale };
      R.check(cw?.ctrl && cw?.prevented && scale === 1, `Ctrl + wheel: page zoom ${cw?.prevented ? 'stopped' : 'NOT stopped'} (scale ${scale})`);

      // Space pauses and resumes
      const p0 = await page.evaluate(() => paused);
      await page.keyboard.press('Space'); const p1 = await page.evaluate(() => paused);
      await page.keyboard.press('Space'); const p2 = await page.evaluate(() => paused);
      const sp = await last('keydown');
      res.space = { p0, p1, p2, prevented: sp?.prevented };
      R.check(p1 === !p0 && p2 === p0 && sp?.prevented, `Space pauses and resumes; page does not scroll`);
      await page.evaluate(() => { paused = true; });

      // Alt-click: offline it is a plain click, and nothing breaks
      await page.keyboard.down('Alt'); await page.mouse.click(640, 120); await page.keyboard.up('Alt');
      res.altClick = { errors: errors.length };
      R.check(!errors.length, 'Alt-click: no error (pings are for online play)');

      // Shift + 1 makes group 1, 1 selects it
      await page.evaluate(ids => { selected.clear(); ids.slice(0, 2).forEach(id => selected.add(byId.get(id))); }, ids);
      await page.keyboard.press('Shift+Digit1');
      await page.evaluate(() => selected.clear());
      await page.keyboard.press('Digit1');
      const g = await page.evaluate(() => ({ group: (groups[1] || []).length, selected: selected.size }));
      res.groups = g;
      R.check(g.group === 2 && g.selected === 2, `Shift + 1 makes a group of ${g.group}; 1 selects ${g.selected}`);

      // double-click selects every unit of that type on screen
      const v = await unitScreen();
      await page.evaluate(() => selected.clear());
      await page.mouse.dblclick(v.sx, v.sy);
      const dc = await page.evaluate(type => ({ n: selected.size, same: [...selected].every(r => r.type === type) }), v.type);
      res.dblclick = dc;
      R.check(dc.n >= 1 && dc.same, `double-click selects ${dc.n} unit(s), all of the clicked type`);

      const h = await pageHealth(page);
      R.check(!errors.length && !h.errors, 'no script errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    } catch (e) { R.check(false, `input test stopped: ${e.message.split('\n')[0]}`); }
    await browser.close();
    console.log('');
  }
}

// ---------- T6.4 saved menu choices ----------
if (want('storage')) {
  out.storage = {};
  for (const name of browsersFor(['chromium', 'firefox', 'webkit'])) {
    console.log(`T6.4 saved menu choices, ${name}`);
    const browser = await launch(name); if (!browser) continue;
    const res = out.storage[name] = {};
    const pressed = page => page.evaluate(() => [...document.querySelectorAll('#facSeg button')].findIndex(b => b.getAttribute('aria-pressed') === 'true'));
    const pickThird = page => page.click('#facSeg button:nth-child(3)');
    // allowed: a choice survives a reload
    {
      const context = await browser.newContext();
      const { page, errors } = await newGamePage(context, site.url);
      const before = await pressed(page);
      await pickThird(page);
      await gotoGame(page, site.url + '?reload=1');
      const after = await pressed(page);
      res.allowed = { before, after };
      R.check(after === 2 && before !== 2 && !errors.length, `storage allowed: nation ${before + 1} chosen as ${3}, after reload ${after + 1}`);
      await context.close();
    }
    // blocked: reading storage throws; the menu starts with today's defaults and no error
    {
      const context = await browser.newContext();
      const { page, errors } = await newGamePage(context, null, { init: () => {
        Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('blocked', 'SecurityError'); } });
      } });
      await gotoGame(page, site.url);
      const first = await pressed(page);
      await pickThird(page);
      const h = await pageHealth(page);
      res.blocked = { first, errors: errors.length + h.errors };
      R.check(first === 0 && !errors.length && !h.errors && !h.errorBox, `storage blocked: defaults (nation ${first + 1}), choices still work, no errors`);
      await context.close();
    }
    // full: every write throws; no error
    {
      const context = await browser.newContext();
      const { page, errors } = await newGamePage(context, null, { init: () => {
        Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
      } });
      await gotoGame(page, site.url);
      await pickThird(page);
      await page.click('#mapSeg button:nth-child(2)').catch(() => {});
      const h = await pageHealth(page);
      res.full = { errors: errors.length + h.errors };
      R.check(!errors.length && !h.errors && !h.errorBox, 'storage full: choices still work, no errors');
      await context.close();
    }
    await browser.close();
    console.log('');
  }
}

// ---------- T6.5 touch-only phone ----------
if (want('touch')) {
  out.touch = {};
  for (const name of browsersFor(['chromium', 'webkit'])) {
    console.log(`T6.5 touch-only phone, 375 x 812, ${name}`);
    const browser = await launch(name); if (!browser) continue;
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    const { page, errors } = await newGamePage(context, site.url);
    const s = await page.evaluate(() => ({ notice: !document.getElementById('siteNotice').hidden, text: document.getElementById('siteNoticeText').textContent,
      inert: document.getElementById('intro').inert }));
    const b = await page.locator('#startBtn').boundingBox();
    if (b) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    const stillMenu = await page.evaluate(() => !started && document.getElementById('setup').classList.contains('hidden'));
    await page.waitForFunction(() => { const i = document.querySelector('#siteNotice img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 5000 }).catch(() => {});
    const img = await page.evaluate(() => document.querySelector('#siteNotice img').naturalWidth);
    out.touch[name] = { ...s, stillMenu, img };
    R.check(s.notice && s.inert && stillMenu && img === 1200 && !errors.length, `notice shown ("${s.text.slice(0, 38)}..."), preview image ${img ? 'loaded' : 'MISSING'}, a tap on Play does nothing`);
    await browser.close();
    console.log('');
  }
}

// ---------- Issue 6: the screens and controls a player uses (window-less Chromium) ----------
// menu     every mode, nation, battlefield, level, flood, extras and sound choice; Party mode on and off; the lineup
//          editor at every size with lobbyProblem's messages
// muster   quick picks, a unit added and removed, every stratagem, every formation, a unit dragged inside the zone, ready
// orders   click, box, right-click move and attack, right-drag line, C R G F Q H M N, groups (Shift + 1-9, recall, twice),
//          double-click by type, minimap click and drag, Space and + / -
// endscreen  concede (two clicks), the report's table and chart with the battle's armies, Rematch, Change your army, Main menu
// turned   (issue 27) all against all from a side start: the view turned, click, right-click, right-drag line, box, minimap
// lesson   the lesson from its first step to "Lesson complete" by mouse and keys
// challenges  (issue 119) each challenge from the menu to its end screen, Try again, a concession, Main menu, best result kept
// Each step checks the page's state or a visible element; any console or script error fails the group.
const SCREENS = ['menu', 'muster', 'orders', 'turned', 'endscreen', 'lesson', 'find', 'challenges'];
if (SCREENS.some(want) && browsersFor(['chromium']).length) {   // Chromium only for now (Firefox and WebKit could not be run where they were written)
  out.screens = {};
  const browser = await launch('chromium');
  if (browser) {
    // runs one group in a fresh page; a thrown error or any console/script error fails it
    const group = async (name, title, fn) => {
      if (!want(name)) return;
      console.log(`Issue 6 ${title}, chromium`);
      const s = Date.now();
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const { page, errors } = await newGamePage(context, site.url);
      try { await fn(page, errors); } catch (e) { R.check(false, `${name} stopped: ${e.message.split('\n')[0]}`); }
      const h = await pageHealth(page).catch(() => ({ errors: 1, lastError: 'page gone' }));
      R.check(!errors.length && !h.errors && !h.errorBox, `${name}: no console or script errors` + (errors.length || h.errors ? ': ' + errors.concat(h.lastError || []).join(' | ') : ''));
      out.screens[name] = { seconds: Math.round((Date.now() - s) / 100) / 10, errors: errors.slice() };
      await context.close();
      console.log('');
    };
    const pressedIs = (page, sel, attr) => page.evaluate(([sel, attr]) => [...document.querySelectorAll(sel)].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset[attr]), [sel, attr]);
    const visible = (page, sel) => page.evaluate(sel => { const e = document.querySelector(sel); return !!e && !e.classList.contains('hidden') && e.getClientRects().length > 0; }, sel);
    // a unit of the given army (default: mine) brought to the middle of the screen; its screen position
    const onScreen = (page, pick = 'mine') => page.evaluate(pick => {
      const ok = r => r.alive && !r.flee && !r.wait && (pick !== 'enemy' ? mine(r) : r.team !== myTeam());
      const u = regs.filter(ok).find(r => pick !== 'cav' || r.t.cav) || regs.find(ok);
      cam.x = flipped() ? WORLD.w - u.x : u.x; cam.y = flipped() ? WORLD.h - u.y : u.y; cam.z = 1.2; clampCam();
      const [sx, sy] = toScreen(u.x, u.y);
      return { id: u.id, type: u.type, sx, sy };
    }, pick);

    // issue 29: Find a game, with the site's list answered here (the local server has no relay)
    await group('find', 'Find a game', async page => {
      let answer = null, asked = 0;
      await page.route('**/lobbies', route => { asked++; return answer ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer) }) : route.fulfill({ status: 200, contentType: 'text/html', body: '<p>not the list</p>' }); });
      const bv = await page.evaluate(() => String(window.__BUILD || '').slice(0, 40));
      const game = (room, o = {}) => ({ room, nm: 'Hana', kind: 'ffa', map: 'crossroads', n: 5, facs: ['rome', 'qin'], free: 1, obj: 0, fl: 2, bv, ...o });
      answer = { rest: false, games: [game('ROOM1'), game('ROOM2', { bv: 'another build' }), game('bad room!'), game('ROOM3', { nm: 'sh1t', kind: 'team', n: 4, free: 2, obj: 1, fl: 0 })] };
      R.check(await visible(page, '#findBtn'), 'Find a game is on the menu of the website');
      await page.click('#findBtn');
      await page.waitForSelector('#find [data-room]', { timeout: 5000 });
      const rows = await page.$$eval('#find [data-room]', b => b.map(x => [x.dataset.room, x.textContent]));
      R.check(rows.length === 2 && rows[0][0] === 'ROOM1' && rows[0][1] === "Join Hana's game · All against all, 5 armies · Crossroads · Romans, Qin · 1 free place · flood" &&
        rows[1][1].startsWith("Join A player's game · Team battle, 4 armies") && /2 free places · objectives$/.test(rows[1][1]),
        `the list shows only this build's well-formed games, a filtered name as "A player": ${JSON.stringify(rows)}`);
      // refresh: every 15 s while open (shortened here), not while the tab is hidden, and stops after 5 minutes without a click (shortened)
      await page.evaluate(() => { FIND.every = 200; findFetch(); });
      const a0 = asked; await page.waitForTimeout(1100);
      const a1 = asked;
      await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }));
      await page.waitForTimeout(300); const a2 = asked; await page.waitForTimeout(800); const a3 = asked;
      await page.evaluate(() => { delete document.hidden; });
      R.check(a1 - a0 >= 3 && a3 === a2, `it refreshes while open (${a1 - a0} reads in 1.1 s at a 0.2 s period) and asks nothing while the tab is hidden (${a3 - a2})`);
      await page.evaluate(() => { FIND.stop = 0; findFetch(); });
      const a4 = asked; await page.waitForTimeout(800);
      const idle = await page.textContent('#find');
      R.check(asked === a4 && /\(stopped\)/.test(idle), 'after the time without a click the list stops and says so');
      await page.evaluate(() => { FIND.stop = 300000; FIND.every = 15000; });
      answer = { rest: true, games: [] };
      await page.click('#findRefresh');
      await page.waitForSelector('#findRest', { timeout: 5000 });
      R.check(asked === a4 + 1 && /Public games rest until midnight UTC/.test(await page.textContent('#find')), 'Refresh reads once more; a resting list says "Public games rest until midnight UTC"');
      answer = null;
      await page.click('#findRefresh');
      await page.waitForFunction(() => /Could not read the list/.test(document.getElementById('find').textContent), null, { timeout: 5000 });
      R.check(true, 'an unreadable list says so');
      answer = { rest: false, games: [game('ROOM1')] };
      await page.click('#findRefresh');
      await page.waitForSelector('#find [data-room="ROOM1"]', { timeout: 5000 });
      await page.fill('#nickIn', '');
      await page.click('#find [data-room="ROOM1"]');
      const nm = await page.evaluate(() => ({ note: document.getElementById('mpNote').textContent, hash: location.hash, on: FIND.on }));
      R.check(/Type your name first/.test(nm.note) && nm.hash === '' && nm.on, `Join without a name asks for one first ("${nm.note}")`);
      await page.click('#findClose');
      const closed = await page.evaluate(() => ({ hidden: document.getElementById('find').classList.contains('hidden'), on: FIND.on }));
      const a5 = asked; await page.waitForTimeout(500);
      R.check(closed.hidden && !closed.on && asked === a5, 'Close hides the list and it asks nothing more');
      await page.click('#findBtn'); await page.waitForSelector('#find [data-room]', { timeout: 5000 });
      await page.click('#findBtn');
      R.check(await page.evaluate(() => !FIND.on), 'the menu button opens and closes the list');
    });

    await group('menu', 'main menu and lineup editor', async page => {
      // every mode
      const kinds = await page.evaluate(() => [...document.querySelectorAll('#modeSeg button')].map(b => b.dataset.kind));
      const modeOk = [];
      for (const k of kinds) { await page.click(`#modeSeg button[data-kind="${k}"]`); if (await page.evaluate(k => KIND === k, k) && (await pressedIs(page, '#modeSeg button', 'kind'))[0] === k) modeOk.push(k); }
      R.check(modeOk.length === kinds.length && kinds.length === 4, `every mode chosen and shown pressed: ${modeOk.join(', ')}`);
      await page.click('#modeSeg button[data-kind="classic"]');
      // every nation, opponent, battlefield and level in Classic
      for (const [seg, attr, v] of [['facSeg', 'fac', 'prefFaction'], ['foeSeg', 'fac', 'prefFoe'], ['mapSeg', 'map', 'prefMap'], ['levelSeg', 'level', 'level']]) {
        const all = await page.evaluate(s => [...document.querySelectorAll(`#${s} button`)].map(b => b.dataset[s === 'mapSeg' ? 'map' : s === 'levelSeg' ? 'level' : 'fac']), seg);
        let ok = 0;
        for (const x of all) {
          await page.click(`#${seg} button[data-${attr}="${x}"]`);
          if (await page.evaluate(([v, x]) => eval(v) === x, [v, x]) && (await pressedIs(page, `#${seg} button`, attr)).includes(x)) ok++;
        }
        R.check(ok === all.length && all.length > 1, `${seg}: each of ${all.length} choices taken and pressed (${all.join(', ')})`);
      }
      // issue 118: Woods in Classic, its note, and the field drawn with its woods
      await page.click('#mapSeg button[data-map="woods"]');
      R.check(await page.evaluate(() => prefMap === 'woods' && /woods/.test(document.getElementById('mapNote').textContent) && MAPS.woods.woods.length === 2), 'Classic: Woods picked, its note shown');
      await page.click('#facSeg button[data-fac="macedon"]'); await page.click('#foeSeg button[data-fac="persia"]'); await page.click('#mapSeg button[data-map="plain"]');
      // flood, extras, sound, objectives and clock
      let fl = 0;
      for (const f of [1, 2, 3, 0]) { await page.click(`#floodSeg button[data-fl="${f}"]`); if (await page.evaluate(f => pref.fl === f && document.getElementById('floodNote').textContent.length > 10, f)) fl++; }
      R.check(fl === 4, `flood Slow, Normal, Fast and Off each set pref.fl and the note (${fl} of 4)`);
      let ex = 0;
      for (const b of [1, 2, 4]) {
        await page.click(`#exSeg button[data-ex="${b}"]`); const on = await page.evaluate(b => !!(pref.xc & b) && /^On:/.test(document.getElementById('exNote').textContent), b);
        await page.click(`#exSeg button[data-ex="${b}"]`); const off = await page.evaluate(b => !(pref.xc & b), b);
        if (on && off) ex++;
      }
      R.check(ex === 3, `extras abilities, fog and limited arrows each turn on (with the note) and off (${ex} of 3)`);
      const snd = [];
      for (const b of [1, 2]) { await page.click(`#sndSeg button[data-snd="${b}"]`); snd.push(await page.evaluate(b => !(pref.snd & b), b)); await page.click(`#sndSeg button[data-snd="${b}"]`); snd.push(await page.evaluate(b => !!(pref.snd & b), b)); }
      R.check(snd.every(Boolean), 'sound: Battle and Background each switch off and on');
      await page.click('#objSeg button[data-obj="1"]'); await page.click('#clockSeg button[data-clock="16"]');
      const obj = await page.evaluate(() => ({ on: pref.obj, clock: pref.clock, note: document.getElementById('objNote').textContent }));
      await page.click('#clockSeg button[data-clock="12"]'); await page.click('#objSeg button[data-obj="0"]');
      R.check(obj.on && obj.clock === 16 && /standards/.test(obj.note) && !(await page.evaluate(() => pref.obj)), 'objectives on with a 16-minute clock, then off again');
      // Party mode, in Classic and in a new mode
      for (const k of ['classic', 'team']) {
        await page.click(`#modeSeg button[data-kind="${k}"]`);
        await page.click('#partyBtn');
        const on = await page.evaluate(() => ({ party: partyOn(), fl: pref.fl, x: pref[KIND === 'classic' ? 'xc' : 'xn'], pressed: document.getElementById('partyBtn').getAttribute('aria-pressed') }));
        await page.click('#partyBtn');
        const off = await page.evaluate(() => ({ party: partyOn(), fl: pref.fl, x: pref[KIND === 'classic' ? 'xc' : 'xn'], pressed: document.getElementById('partyBtn').getAttribute('aria-pressed') }));
        R.check(on.party && on.fl === 3 && on.x === 7 && on.pressed === 'true' && !off.party && off.fl === 0 && off.x === (k === 'classic' ? 0 : 1) && off.pressed === 'false',
          `Party mode in ${k}: on (extras ${on.x}, Fast flood), off again (extras ${off.x}, flood ${off.fl})`);
      }
      // the lineup editor: every size of every new mode, and the battlefields of the new modes
      const sizes = {};
      for (const k of ['team', 'bots', 'ffa']) {
        await page.click(`#modeSeg button[data-kind="${k}"]`);
        const all = await page.evaluate(() => [...document.querySelectorAll('#sizeSeg button')].map(b => Number(b.dataset.size)));
        sizes[k] = [];
        for (const n of all) {
          await page.click(`#sizeSeg button[data-size="${n}"]`);
          const r = await page.evaluate(n => ({ size: lobbySize(LINEUP), armies: ARMIES.length, rows: document.querySelectorAll('#lobby table tr').length - 1,
            pressed: document.querySelector('#sizeSeg button[aria-pressed="true"]')?.dataset.size }), n);
          const want = k === 'ffa' ? n : 2 * n;
          if (r.size === n && r.armies === want && r.rows === want && Number(r.pressed) === n) sizes[k].push(n);
        }
        R.check(sizes[k].length === all.length, `lineup ${k}: sizes ${sizes[k].join(', ')} of ${all.join(', ')} give that many armies in the table and on the field`);
      }
      const armies = Object.values(sizes).flat().length;
      R.check(armies === 13 && sizes.team.includes(2) && sizes.ffa.includes(8), 'lineups of 2 to 8 armies covered');
      await page.click('#modeSeg button[data-kind="ffa"]');
      const maps = await page.evaluate(() => [...document.querySelectorAll('#mapSeg button')].map(b => b.dataset.map));
      let mp = 0; for (const m of maps) { await page.click(`#mapSeg button[data-map="${m}"]`); if (await page.evaluate(m => LINEUP.map === m, m)) mp++; }
      await page.click('#mapSeg button[data-map="woods"]');
      R.check(await page.evaluate(() => LINEUP.map === 'woods' && MAP.woods && woodIdx(WORLD.w * 340 / 3200, WORLD.h / 2) >= 0 && woodIdx(WORLD.w / 2, WORLD.h / 2) < 0), 'all against all: Woods picked, the field has its woods');
      await page.click('#modeSeg button[data-kind="team"]'); await page.click('#mapSeg button[data-map="woods"]');
      R.check(await page.evaluate(() => LINEUP.map === 'woods' && MAP.woods && woodIdx(WORLD.w * 340 / 3200, WORLD.h / 2) >= 0 && woodIdx(WORLD.w / 2, WORLD.h / 2) < 0), 'team battle: Woods picked, the field has its woods');
      await page.click('#modeSeg button[data-kind="ffa"]');
      R.check(mp === maps.length && maps.includes('crossroads'), `all against all battlefields: ${maps.join(', ')} each set the lineup's field`);
      // lobbyProblem: a team left empty, all against all with two armies, an open place without a friend
      await page.click('#modeSeg button[data-kind="team"]'); await page.click('#sizeSeg button[data-size="2"]');
      const north = await page.evaluate(() => LINEUP.sl.map((x, i) => [x, i]).filter(([x]) => x.k !== 'x' && x.team === 1).map(([, i]) => i));
      for (const i of north) await page.selectOption(`#lobby select[data-slot="${i}"][data-f="k"]`, 'x');
      R.check(await page.evaluate(() => LINEUP.sl.every(x => x.team !== 1 || x.k === 'x')), 'both northern places closed in the lineup editor');
      await page.click('#startBtn');
      const p1 = await page.evaluate(() => ({ note: document.getElementById('mpNote').textContent, setup: !document.getElementById('setup').classList.contains('hidden') }));
      R.check(p1.note === 'Each team needs at least one army.' && !p1.setup, `team with no northern army: "${p1.note}", stays on the menu`);
      await page.click('#modeSeg button[data-kind="ffa"]'); await page.click('#sizeSeg button[data-size="3"]');
      const keep = await page.evaluate(() => LINEUP.sl.findIndex(x => x.k === 'a'));
      await page.selectOption(`#lobby select[data-slot="${keep}"][data-f="k"]`, 'x');
      await page.click('#startBtn');
      const p2 = await page.evaluate(() => ({ note: document.getElementById('mpNote').textContent, on: LINEUP.sl.filter(x => x.k !== 'x').length }));
      R.check(p2.note === 'All against all needs at least three armies.' && p2.on === 2, `all against all with ${p2.on} armies: "${p2.note}"`);
      const p3 = await page.evaluate(() => lobbyProblem({ ...LINEUP, sl: LINEUP.sl.map((x, i) => i === 1 ? { ...x, k: 'o' } : x) }));
      R.check(p3 === 'Every open place needs a friend, or give it to the computer.', `an open place: "${p3}"`);
      // the lineup's own choices: a nation and a level for a computer army, and the budget handicap
      await page.click('#sizeSeg button[data-size="4"]');
      const slot = await page.evaluate(() => LINEUP.sl.findIndex(x => x.k === 'a'));
      await page.selectOption(`#lobby select[data-slot="${slot}"][data-f="fac"]`, 'qin');
      await page.selectOption(`#lobby select[data-slot="${slot}"][data-f="lvl"]`, 'general');
      await page.selectOption(`#lobby select[data-slot="${slot}"][data-f="hc"]`, '80');
      const sl = await page.evaluate(s => ({ ...LINEUP.sl[s], prob: lobbyProblem(LINEUP) }), slot);
      R.check(sl.fac === 'qin' && sl.lvl === 'general' && sl.hc === 80 && sl.prob === '', `a computer place set to the Qin at General with an 80% budget; the lineup is fine`);
      await page.click('#modeSeg button[data-kind="bots"]');
      await page.selectOption('#lobby select[data-bot="fac"]', 'rome'); await page.selectOption('#lobby select[data-bot="lvl"]', 'captain');
      const bots = await page.evaluate(() => LINEUP.sl.slice(4).filter(x => x.k !== 'x').every(x => x.fac === 'rome' && x.lvl === 'captain'));
      R.check(bots, 'Friends vs computer: the computer\'s nation and level apply to every computer army');
    });

    await group('muster', 'muster and deploy', async page => {
      await page.click('#modeSeg button[data-kind="classic"]');
      await page.click('#startBtn');
      await page.waitForSelector('#setup:not(.hidden)');
      // every quick pick
      const picks = await page.evaluate(() => [...document.querySelectorAll('#presets button')].map(b => b.dataset.preset));
      let pk = 0;
      for (const p of picks) {
        await page.click(`#presets button[data-preset="${p}"]`);
        if (await page.evaluate(p => { const c = presetFor(setup.side, setup.faction, p); return Object.keys(c).every(k => (setup.spec.c[k] | 0) === (c[k] | 0)) && Number(document.getElementById('pointsNum').textContent.replace(/,/g, '')) > 0; }, p)) pk++;
      }
      R.check(pk === picks.length && picks.length > 1, `quick picks ${picks.join(', ')} each put their units on the muster`);
      // a unit removed and added again with the roster's buttons
      const t = await page.evaluate(() => Object.keys(setup.spec.c).find(k => setup.spec.c[k] > 0 && document.querySelector(`#roster button[data-t="${k}"][data-d="-1"]`)));
      const n0 = await page.evaluate(t => setup.spec.c[t], t);
      await page.click(`#roster button[data-t="${t}"][data-d="-1"]`); const n1 = await page.evaluate(t => setup.spec.c[t] | 0, t);
      await page.click(`#roster button[data-t="${t}"][data-d="1"]`); const n2 = await page.evaluate(t => setup.spec.c[t] | 0, t);
      R.check(n1 === n0 - 1 && n2 === n0, `${t}: ${n0}, one removed (${n1}), one added (${n2})`);
      // every stratagem, ending on stakes
      const sts = await page.evaluate(() => [...document.querySelectorAll('#stratSel option')].map(o => o.value));
      let st = 0;
      for (const k of [...sts.filter(k => k !== 'stakes'), 'stakes']) {
        await page.selectOption('#stratSel', k);
        if (k === 'flank') await page.selectOption('#stratSide', 'l');
        const r = await page.evaluate(() => ({ k: (setup.spec.st || { k: 'none' }).k, s: setup.spec.st && setup.spec.st.s, unit: !document.getElementById('stratUnit').classList.contains('hidden') }));
        if (r.k === k && (k !== 'flank' || r.s === 'l')) st++;
      }
      R.check(st === sts.length && sts.length >= 5, `every stratagem chosen (${sts.join(', ')}); flank march from the left`);
      // deploy: every formation
      await page.click('#nextBtn');
      await page.waitForSelector('#deploy:not(.hidden)');
      const forms = await page.evaluate(() => [...document.querySelectorAll('#forms button')].map(b => b.dataset.form));
      let fm = 0;
      for (const f of forms) { await page.click(`#forms button[data-form="${f}"]`); if (await page.evaluate(f => setup.spec.f === f && document.querySelector(`#forms button[data-form="${f}"]`).getAttribute('aria-pressed') === 'true', f)) fm++; }
      R.check(fm === forms.length && forms.length >= 3, `every formation (${forms.join(', ')}) chosen and pressed`);
      await page.click(`#forms button[data-form="${forms[0]}"]`);
      // drag a unit inside the zone
      const u = await page.evaluate(() => { const r = regs.find(r => !r.ghost && !r.hero); const [sx, sy] = toScreen(r.x, r.y); return { name: r.name, x: r.x, y: r.y, sx, sy }; });
      await page.mouse.move(u.sx, u.sy); await page.mouse.down();
      await page.mouse.move(u.sx + 60, u.sy - 30, { steps: 6 }); await page.mouse.up();
      const d = await page.evaluate(name => { const r = regs.find(r => r.name === name && !r.ghost), Z = zoneFor(setup.side, setup.spec);
        return { f: setup.spec.f, moved: Math.hypot(r.x - r.home.x, r.y - r.home.y), x: r.x, y: r.y, inZone: r.x >= Z.x0 && r.x <= Z.x1 && r.y >= Z.y0 && r.y <= Z.y1, pos: (setup.spec.pos || []).length }; }, u.name);
      const dist = Math.round(Math.hypot(d.x - u.x, d.y - u.y));
      R.check(d.f === 'custom' && dist > 10 && d.inZone && d.pos > 0, `a unit dragged ${dist} inside the zone: formation becomes custom with ${d.pos} positions`);
      // ready: the battle starts with the stratagem and the dragged position
      await page.click('#readyBtn');
      await page.waitForFunction(() => started && !deploying, null, { timeout: 15000 });
      const b = await page.evaluate(name => { const r = regs.find(r => r.name === name && mine(r)); return { started, stakes: regs.some(r => mine(r) && r.stakes), x: r.x, y: r.y }; }, u.name);
      R.check(b.started && b.stakes && Math.hypot(b.x - d.x, b.y - d.y) < 2, 'ready: the battle starts with the stakes and the unit where it was dragged');
    });

    await group('orders', 'battle orders and keys', async page => {
      await page.click('#modeSeg button[data-kind="classic"]');
      await page.click('#exSeg button[data-ex="1"]');            // abilities, for Q
      await toBattle(page, 'classic');
      await page.evaluate(() => { paused = true; selected.clear(); });
      const sel = () => page.evaluate(() => [...selected].map(r => r.id));
      // click selects one unit; a box selects several
      const u = await onScreen(page);
      await page.mouse.click(u.sx, u.sy);
      await page.waitForTimeout(150);
      const s1 = await sel(), pnl = await page.evaluate(() => { const p = document.getElementById('panel'); return getComputedStyle(p).display !== 'none' ? p.textContent : ''; });
      R.check(s1.length === 1 && s1[0] === u.id && pnl.length > 0, `a click selects the unit (${s1.join(', ')}) and shows its panel ("${pnl.slice(0, 30)}...")`);
      await page.evaluate(() => { cam.z = 0.35; cam.x = WORLD.w / 2; cam.y = WORLD.h * 0.8; clampCam(); });
      const box = await page.evaluate(() => { const m = regs.filter(r => mine(r) && r.alive); const p = m.map(r => toScreen(r.x, r.y));
        return { x0: Math.min(...p.map(q => q[0])) - 20, y0: Math.min(...p.map(q => q[1])) - 20, x1: Math.max(...p.map(q => q[0])) + 20, y1: Math.max(...p.map(q => q[1])) + 20, n: m.length }; });
      await page.mouse.move(Math.max(2, box.x0), Math.max(2, box.y0)); await page.mouse.down();
      await page.mouse.move(Math.min(1278, box.x1), Math.min(798, box.y1), { steps: 8 }); await page.mouse.up();
      const s2 = await sel();
      R.check(s2.length >= 3, `a box selects ${s2.length} of ${box.n} units`);
      // right-click on open ground moves; on an enemy attacks
      const v = await onScreen(page);
      await page.evaluate(id => { selected.clear(); selected.add(byId.get(id)); }, v.id);
      await page.mouse.click(v.sx + 80, v.sy - 100, { button: 'right' });
      const mv = await page.evaluate(id => { const r = byId.get(id); return { d: Math.hypot(r.tx - r.x, r.ty - r.y), target: !!r.target }; }, v.id);
      R.check(mv.d > 40 && !mv.target, `right-click on open ground: the unit marches ${Math.round(mv.d)}`);
      const e = await onScreen(page, 'enemy');
      await page.mouse.click(e.sx, e.sy, { button: 'right' });
      const at = await page.evaluate(id => byId.get(id).target?.id, v.id);
      R.check(at === e.id, `right-click on an enemy: the unit attacks it (target ${at}, enemy ${e.id})`);
      // right-drag forms a line
      const w = await onScreen(page);
      const ids = await page.evaluate(() => { selected.clear(); const a = regs.filter(r => r.alive && mine(r) && !r.hero).slice(0, 3); a.forEach(r => selected.add(r)); return a.map(r => r.id); });
      await page.mouse.move(w.sx - 150, w.sy - 150); await page.mouse.down({ button: 'right' });
      await page.mouse.move(w.sx + 150, w.sy - 150, { steps: 10 }); await page.mouse.up({ button: 'right' });
      const line = await page.evaluate(ids => ids.map(id => { const r = byId.get(id); return [r.tx, r.ty, r.tfacing]; }), ids);
      let spread = 0; for (const a of line) for (const b of line) spread = Math.max(spread, Math.hypot(a[0] - b[0], a[1] - b[1]));
      R.check(spread > 60 && line.every(l => l[2] != null), `right-drag lines up ${ids.length} units ${Math.round(spread)} long`);
      // the order keys on the selection
      const st = () => page.evaluate(ids => ids.map(id => { const r = byId.get(id); return { c: r.chargeOrder, run: !!r.run, hold: !!r.hold, form: r.form || 'tight', tgt: !!r.target, still: Math.hypot(r.tx - r.x, r.ty - r.y) < 1 }; }), ids);
      await page.keyboard.press('KeyC'); const c = await st();
      R.check(c.every(x => x.c && x.tgt), 'C: every selected unit charges an enemy');
      await page.keyboard.press('KeyR'); const r1 = await st(); await page.keyboard.press('KeyR'); const r2 = await st();
      R.check(r1.every(x => x.run) && r2.every(x => !x.run), 'R: run on, and off again');
      await page.keyboard.press('KeyG'); const g1 = await st(); await page.keyboard.press('KeyG'); const g2 = await st();
      R.check(g1.every(x => x.hold && !x.c && !x.tgt) && g2.every(x => !x.hold), 'G: hold ground (the charge is dropped), and released again');
      await page.keyboard.press('KeyF'); const f1 = await st(); await page.keyboard.press('KeyF'); const f2 = await st();
      R.check(f1.every(x => x.form !== 'tight') && f2.every(x => x.form === 'tight'), `F: open order (${f1.map(x => x.form).join(', ')}), and tight again`);
      await page.mouse.click(w.sx, w.sy - 300, { button: 'right' });
      await page.keyboard.press('KeyH'); const h = await st();
      R.check(h.every(x => x.still && !x.tgt), 'H: the units halt where they stand');
      const abLeft = () => page.evaluate(() => { const h = regs.find(r => r.hero && mine(r)); return Math.max(0, (h.abT || 0) - time); });
      const q0 = await abLeft(); await page.keyboard.press('KeyQ'); const q1 = await abLeft();
      R.check(q0 === 0 && q1 > 60, `Q: the King's ability is used (cooldown ${Math.round(q1)} s)`);
      const m0 = await page.evaluate(() => showMini); await page.keyboard.press('KeyM'); const m1 = await page.evaluate(() => showMini);
      const mHid = await page.evaluate(() => getComputedStyle(document.getElementById('mini')).display === 'none' || document.getElementById('mini').classList.contains('hidden'));
      await page.keyboard.press('KeyM'); const m2 = await page.evaluate(() => showMini);
      R.check(m1 === !m0 && m2 === m0, `M: minimap hidden (${mHid ? 'not drawn' : 'flag off'}) and shown again`);
      const n0 = await page.evaluate(() => pref.snd); await page.keyboard.press('KeyN');
      const n1 = await page.evaluate(() => ({ snd: pref.snd, btn: document.getElementById('sndBtn').textContent })); await page.keyboard.press('KeyN');
      const n2 = await page.evaluate(() => pref.snd);
      R.check(n0 && n1.snd === 0 && n2 === n0, `N: sound off ("${n1.btn.trim()}") and on again`);
      // groups: Shift + 2 makes one, 2 recalls it, 2 twice looks at it
      await page.keyboard.press('Shift+Digit2');
      const g = await page.evaluate(() => ({ n: (groups[2] || []).length }));
      await page.evaluate(() => { selected.clear(); cam.x = 100; cam.y = 100; clampCam(); });
      const cam0 = await page.evaluate(() => [cam.x, cam.y]);
      await page.keyboard.press('Digit2'); const once = await page.evaluate(() => ({ n: selected.size, cam: [cam.x, cam.y] }));
      await page.keyboard.press('Digit2'); const twice = await page.evaluate(() => [cam.x, cam.y]);
      R.check(g.n === 3 && once.n === 3 && once.cam[0] === cam0[0] && Math.hypot(twice[0] - cam0[0], twice[1] - cam0[1]) > 50,
        `Shift + 2 makes a group of ${g.n}; 2 selects ${once.n}; 2 twice moves the camera to it`);
      // double-click selects every unit of that type on screen
      const dv = await onScreen(page);
      await page.evaluate(() => selected.clear());
      await page.mouse.dblclick(dv.sx, dv.sy);
      const dc = await page.evaluate(type => ({ n: selected.size, same: [...selected].every(r => r.type === type) }), dv.type);
      R.check(dc.n >= 1 && dc.same, `double-click selects ${dc.n} unit(s) of the clicked type`);
      // minimap: a click looks there, a drag follows the mouse
      const mb = await page.locator('#mini').boundingBox();
      await page.mouse.click(mb.x + mb.width * 0.2, mb.y + mb.height * 0.3);
      const k1 = await page.evaluate(() => [cam.x, cam.y]);
      await page.mouse.move(mb.x + mb.width * 0.2, mb.y + mb.height * 0.3); await page.mouse.down();
      await page.mouse.move(mb.x + mb.width * 0.8, mb.y + mb.height * 0.7, { steps: 6 }); await page.mouse.up();
      const k2 = await page.evaluate(() => [cam.x, cam.y, WORLD.w, WORLD.h]);
      R.check(k1[0] < k2[2] * 0.45 && k2[0] > k1[0] + 200 && k2[1] > k1[1], `minimap: a click looks at (${k1.map(Math.round).join(', ')}), a drag moves to (${k2.slice(0, 2).map(Math.round).join(', ')})`);
      // pause and speed
      await page.evaluate(() => { paused = false; });
      await page.keyboard.press('Space'); const p1 = await page.evaluate(() => paused);
      await page.keyboard.press('Space'); const p2 = await page.evaluate(() => paused);
      await page.keyboard.press('Equal'); await page.keyboard.press('Equal'); await page.keyboard.press('Equal');
      const sp3 = await page.evaluate(() => speed);
      await page.keyboard.press('Minus'); const sp2 = await page.evaluate(() => speed);
      await page.keyboard.press('Minus'); await page.keyboard.press('Minus'); const sp1 = await page.evaluate(() => speed);
      const t0 = await page.evaluate(() => time); await page.waitForTimeout(400); const t1 = await page.evaluate(() => time);
      R.check(p1 && !p2 && sp3 === 3 && sp2 === 2 && sp1 === 1 && t1 > t0, `Space pauses and resumes; + speeds up to ${sp3}x, - back to ${sp2}x and ${sp1}x; time runs (${(t1 - t0).toFixed(2)} s)`);
    });

    // issue 27: a solo all against all battle of seven from the second start (turned 51 degrees, not a quarter turn): the
    // view is turned so the army starts at the bottom of the screen, centred, facing up; a click, a box, a right-click,
    // a right-drag line and the minimap land where pointed
    await group('turned', 'all against all, the view turned for a start at a slant', async page => {
      await page.click('#modeSeg button[data-kind="ffa"]');
      await page.click('#sizeSeg button[data-size="7"]');
      await page.evaluate(() => { LINEUP.sw = 1; });   // one place round: a start at a slant
      await page.click('#startBtn'); await page.click('#nextBtn'); await page.click('#readyBtn');
      await page.waitForFunction(() => started && !deploying, null, { timeout: 15000 });
      await page.evaluate(() => { countdown = 0; paused = true; selected.clear(); });
      const v = await page.evaluate(() => {
        const A = ARMIES[myArmy], z = cam.z, [ax, ay] = toScreen(A.ox, A.oy), [bx, by] = toScreen(A.ox + A.fwd[0] * 100, A.oy + A.fwd[1] * 100), [cx, cy] = toScreen(WORLD.w / 2, WORLD.h / 2);
        return { fwd: A.fwd, n: ARMIES.length, ux: (bx - ax) / (100 * z), uy: (by - ay) / (100 * z), below: (ay - cy) / z, side: Math.abs(ax - cx) / z, rot: viewRot()[1] !== 0, ax, ay, W, H };
      });
      const slant = Math.min(Math.abs(v.fwd[0]), Math.abs(v.fwd[1])) > 0.3;
      R.check(v.n === 7 && slant && v.rot && Math.abs(v.ux) < 0.01 && Math.abs(v.uy + 1) < 0.01 && v.below > 300 && v.side < 1,
        `a start at a slant (facing ${v.fwd.map(x => x.toFixed(2)).join(', ')}, ${v.n} armies) is drawn below the field's centre (${Math.round(v.below)}) facing straight up`);
      R.check(Math.abs(v.ax - v.W / 2) < 40 && v.ay > v.H / 2 && v.ay < v.H - 20,
        `the battle opens with the army's front centre on screen, centred and in the lower half (${Math.round(v.ax)}, ${Math.round(v.ay)} in ${v.W} x ${v.H})`);
      const sel = () => page.evaluate(() => [...selected].map(r => r.id));
      const u = await page.evaluate(() => {
        const A = ARMIES[myArmy], r = regs.find(r => mine(r) && r.alive && !r.hero);
        [cam.x, cam.y] = w2v(r.x, r.y); cam.z = 1.2; clampCam();
        const [sx, sy] = toScreen(r.x, r.y);
        return { id: r.id, x: r.x, y: r.y, fx: A.fwd[0], fy: A.fwd[1], facing: A.facing, sx, sy, z: cam.z };
      });
      await page.mouse.click(u.sx, u.sy);
      const s1 = await sel();
      R.check(s1.length === 1 && s1[0] === u.id, `a click on a unit of the turned view selects it (${s1.join(', ')})`);
      await page.mouse.click(u.sx + 120, u.sy, { button: 'right' });
      const mv = await page.evaluate(id => { const r = byId.get(id); return [r.tx, r.ty]; }, u.id);
      const wantM = [u.x - u.fy * 120 / u.z, u.y + u.fx * 120 / u.z];   // right on the screen is the army's right
      R.check(Math.hypot(mv[0] - wantM[0], mv[1] - wantM[1]) < 1, `a right-click 120 px right of the unit sends it to the army's right (${mv.map(Math.round).join(', ')}, wanted ${wantM.map(Math.round).join(', ')})`);
      await page.mouse.move(u.sx, u.sy - 100); await page.mouse.down({ button: 'right' });
      await page.mouse.move(u.sx, u.sy - 200, { steps: 8 }); await page.mouse.up({ button: 'right' });
      const ln = await page.evaluate(id => { const r = byId.get(id); return [r.tx, r.ty, r.tfacing]; }, u.id);
      const wantL = [u.x + u.fx * 100 / u.z, u.y + u.fy * 100 / u.z];
      let df = ln[2] - u.facing; while (df > Math.PI) df -= 2 * Math.PI; while (df < -Math.PI) df += 2 * Math.PI;
      R.check(Math.hypot(ln[0] - wantL[0], ln[1] - wantL[1]) < 1 && Math.abs(df) < 0.02, `a right-drag up the screen lines the unit up straight ahead of the army, facing its way (${ln.slice(0, 2).map(Math.round).join(', ')}, wanted ${wantL.map(Math.round).join(', ')})`);
      // a box selects exactly the units whose places lie inside it on the screen (not a box square to the map)
      const part = await page.evaluate(() => { selected.clear(); cam.z = 0.6; clampCam(); const A = ARMIES[myArmy]; [cam.x, cam.y] = w2v(A.ox, A.oy); clampCam();
        const [x, y] = toScreen(A.ox, A.oy); return { x0: Math.round(x - 100), y0: Math.round(y - 100), x1: Math.round(x + 100), y1: Math.round(y + 100) }; });
      await page.mouse.move(part.x0, part.y0); await page.mouse.down();
      await page.mouse.move(part.x1, part.y1, { steps: 8 }); await page.mouse.up();
      const pb = await page.evaluate(b => {
        const want = regs.filter(r => r.alive && !r.flee && !r.wait && mine(r)).filter(r => { const [x, y] = toScreen(r.x, r.y); return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; }).map(r => r.id).sort((a, c) => a - c);
        return { want, got: [...selected].map(r => r.id).sort((a, c) => a - c) };
      }, part);
      R.check(pb.want.length > 0 && JSON.stringify(pb.want) === JSON.stringify(pb.got), `a 200 x 200 box on the army selects exactly the ${pb.want.length} units inside it on the screen (${pb.got.join(', ')})`);
      await page.evaluate(() => { selected.clear(); cam.z = 0.35; clampCam(); const A = ARMIES[myArmy]; [cam.x, cam.y] = w2v(A.ox, A.oy); clampCam(); });
      const box = await page.evaluate(() => { const m = regs.filter(r => mine(r) && r.alive && !r.flee && !r.wait); const p = m.map(r => toScreen(r.x, r.y));
        return { x0: Math.min(...p.map(q => q[0])) - 20, y0: Math.min(...p.map(q => q[1])) - 20, x1: Math.max(...p.map(q => q[0])) + 20, y1: Math.max(...p.map(q => q[1])) + 20, n: m.length }; });
      await page.mouse.move(Math.max(2, box.x0), Math.max(2, box.y0)); await page.mouse.down();
      await page.mouse.move(Math.min(1278, box.x1), Math.min(798, box.y1), { steps: 8 }); await page.mouse.up();
      const s2 = await sel();
      R.check(s2.length === box.n, `a box round the army in the turned view selects ${s2.length} of ${box.n} units`);
      // the minimap: a click on the army's dot looks at the army
      const mb = await page.locator('#mini').boundingBox();
      const dot = await page.evaluate(() => { const A = ARMIES[myArmy], b = mini.getBoundingClientRect(), [mx, my] = miniOf(...w2v(A.ox, A.oy), miniQ()); return [mx / WORLD.w * b.width, my / WORLD.h * b.height]; });
      await page.mouse.click(mb.x + dot[0], mb.y + dot[1]);
      const look = await page.evaluate(() => { const A = ARMIES[myArmy], [x, y] = toWorld(W / 2, H / 2); return { d: Math.hypot(x - A.ox, y - A.oy), px: WORLD.w / mini.clientWidth / miniQ() }; });   // px: map units in a minimap pixel
      R.check(look.d < 2 * look.px, `a click on the army's place on the turned minimap looks at the army (${Math.round(look.d)} from its front; a minimap pixel is ${Math.round(look.px)} map units, and the browser gives whole pixels)`);
      await page.evaluate(() => { paused = false; });
    });

    await group('endscreen', 'concede, report and end screen', async page => {
      await page.click('#modeSeg button[data-kind="team"]');
      await page.click('#sizeSeg button[data-size="2"]');
      await toBattle(page, 'team');
      // some battle time first, so the report has samples for its chart
      await page.evaluate(() => { const t0 = performance.now(); while (time < 20 && performance.now() - t0 < 5000) update(1 / 30); });
      await page.waitForSelector('#concedeBtn:not(.hidden)');
      await page.click('#concedeBtn');
      const armed = await page.evaluate(() => ({ text: document.getElementById('concedeBtn').textContent, over, my: myConcede }));
      await page.click('#concedeBtn');
      await page.waitForSelector('#end:not(.hidden)', { timeout: 10000 });
      const end = await page.evaluate(() => ({ my: myConcede, title: document.getElementById('endTitle').textContent, sub: document.getElementById('endSub').textContent,
        rows: [...document.querySelectorAll('#endReport table tr')].slice(1).map(tr => tr.textContent), svg: !!document.querySelector('#endReport svg'),
        names: ARMIES.map(A => armyWho(A)), n: ARMIES.length, winner }));
      R.check(armed.text === 'Concede? Click again' && !armed.my && !armed.over, 'Concede: the first click asks again and the battle goes on');
      R.check(end.my && end.winner === 1 && /conceded/i.test(end.title + end.sub), `the second click ends it: "${end.title}" / "${end.sub}"`);
      const named = end.rows.length === end.n && end.names.every(nm => end.rows.some(r => r.includes(nm))) && end.rows.filter(r => r.includes('(you)')).length === 1;
      R.check(named && end.svg, `battle report: ${end.rows.length} rows for the ${end.n} armies (${[...new Set(end.names)].join(', ')}), one marked (you), and the chart${named ? '' : ': ' + end.rows.join(' | ')}${end.svg ? '' : ' MISSING'}`);
      // Rematch: a new battle with the same armies at swapped starts
      const z0 = await page.evaluate(() => ARMIES.map(A => A.zone.y0));
      await page.click('#rematchBtn');
      await page.waitForFunction(() => !document.getElementById('setup').classList.contains('hidden') || !document.getElementById('deploy').classList.contains('hidden') || (started && !over), null, { timeout: 10000 });
      if (await visible(page, '#setup')) await page.click('#nextBtn');
      if (await visible(page, '#deploy')) await page.click('#readyBtn');
      await page.waitForFunction(() => started && !deploying && !over, null, { timeout: 15000 });
      const re = await page.evaluate(() => ({ n: ARMIES.length, z: ARMIES.map(A => A.zone.y0), sw: LINEUP.sw, end: document.getElementById('end').classList.contains('hidden') }));
      R.check(re.n === end.n && re.end && re.sw === 1 && re.z.join() !== z0.join(), `Rematch: ${re.n} armies again, starts swapped (rematch ${re.sw})`);
      // to the end, then Change your army: back to the muster screen
      await page.evaluate(() => { countdown = 0; });
      const r = await finishBattle(page);
      await page.waitForSelector('#end:not(.hidden)', { timeout: 20000 });
      await page.click('#againBtn');
      const ag = await page.evaluate(() => ({ setup: !document.getElementById('setup').classList.contains('hidden'), end: document.getElementById('end').classList.contains('hidden'), sub: document.getElementById('setupSub').textContent }));
      R.check(r.over && ag.setup && ag.end && /You command/.test(ag.sub), `after a battle of ${Math.round(r.time)} s, Change your army opens the muster screen`);
      // and through deploy to another end, then Main menu
      await page.click('#nextBtn'); await page.click('#readyBtn');
      await page.waitForFunction(() => started && !deploying, null, { timeout: 15000 });
      await page.evaluate(() => { countdown = 0; });
      await page.click('#concedeBtn'); await page.click('#concedeBtn');
      await page.waitForSelector('#end:not(.hidden)', { timeout: 10000 });
      await page.click('#menuBtn');
      const menu = await page.evaluate(() => ({ intro: !document.getElementById('intro').classList.contains('hidden'), started, kind: KIND }));
      R.check(menu.intro && !menu.started && menu.kind === 'team', 'Main menu: back on the menu, in the same mode');
    });

    await group('lesson', 'the lesson', async page => {
      await page.click('#tutBtn');
      await page.waitForFunction(() => started && !deploying && tut, null, { timeout: 15000 });
      await page.evaluate(() => { countdown = 0; });
      const step = () => page.evaluate(() => ({ n: tut.step, done: tut.done, text: document.getElementById('tutStep').textContent, shown: !document.getElementById('tutBox').classList.contains('hidden') }));
      const s0 = await step();
      R.check(s0.n === 0 && s0.shown && s0.text === 'Lesson · step 1 of 6', `the lesson opens on "${s0.text}"`);
      const done = [];
      const expect = async (n, what) => { await page.waitForFunction(n => tut.step >= n, n, { timeout: 3000 }).catch(() => {}); const s = await step(); if (s.n === n) done.push(what); return s; };
      // 1 select: a click on a unit
      const u = await onScreen(page);
      await page.mouse.click(u.sx, u.sy);
      await expect(1, 'select');
      // 2 move: right-click on open ground
      await page.mouse.click(u.sx, u.sy - 120, { button: 'right' });
      await expect(2, 'move');
      // 3 line: a right-drag with a few units selected
      await page.evaluate(() => { selected.clear(); regs.filter(r => mine(r) && !r.hero).slice(0, 3).forEach(r => selected.add(r)); });
      await page.mouse.move(u.sx - 150, u.sy - 150); await page.mouse.down({ button: 'right' });
      await page.mouse.move(u.sx + 150, u.sy - 150, { steps: 10 }); await page.mouse.up({ button: 'right' });
      await expect(3, 'line');
      // 4 charge: cavalry selected, C
      const cv = await onScreen(page, 'cav');
      await page.mouse.click(cv.sx, cv.sy);
      await page.keyboard.press('KeyC');
      const s4 = await expect(4, 'charge');
      const calm = await page.evaluate(() => tut.calm);
      // 5 hold: the phalanx, G
      await page.evaluate(() => { selected.clear(); regs.filter(r => mine(r) && r.type === 'phalanx').forEach(r => selected.add(r)); });
      await page.keyboard.press('KeyG');
      await expect(5, 'hold');
      // 6 ability: Q
      await page.keyboard.press('KeyQ');
      const s6 = await expect(6, 'ability');
      R.check(done.length === 6 && !calm && s4.n === 4, `every step done by mouse and keys: ${done.join(', ')}; the enemy moves after the charge`);
      R.check(s6.done && s6.text === 'Lesson complete', `the box says "${s6.text}"`);
      await page.click('#tutSkip');
      const hid = await page.evaluate(() => document.getElementById('tutBox').classList.contains('hidden'));
      R.check(hid, '"Hide" closes the lesson box');
    });

    // issue 119: each challenge from the menu's list to the end screen (the goal reached by setting the battle's state through
    // page JS), Try again, a concession, Main menu, and the best result kept in the remembered choices
    await group('challenges', 'challenges', async page => {
      const kind0 = await page.evaluate(() => KIND);
      const FF = {
        hill: () => { countdown = 0; for (let i = 0; i < 300; i++) update(1 / 30); const held = obj.points[0].owner === myTeam(); time = 359.99; update(1 / 30); return held; },
        water: () => { countdown = 0; time = 479.99; update(1 / 30); return endByFlood; },
        few: () => { countdown = 0; for (const r of regs) if (r.hero && r.team !== myTeam()) r.flee = true; update(1 / 30); return true; },
      };
      const TITLE = { hill: /^Victory$/, water: /^(Victory|Defeat|A draw)$/, few: /^Victory$/ };
      for (const k of ['hill', 'water', 'few']) {
        await page.click('#chalBtn');
        const list = await page.evaluate(() => [...document.querySelectorAll('#chalList button[data-chal]')].map(b => [b.dataset.chal, b.parentElement.textContent.length]));
        R.check(list.length === 3 && list.every(([, n]) => n > 40) && await visible(page, '#chalList'), `${k}: Challenges lists ${list.map(x => x[0]).join(', ')}, each with its description`);
        await page.click(`#chalList button[data-chal="${k}"]`);
        await page.waitForFunction(k => started && chal && chal.k === k, k, { timeout: 15000 });
        const st = await page.evaluate(() => ({ armies: ARMIES.length, teams: ARMIES.map(A => A.team).join(''), clock: rules.clock, fl: rules.fl, obj: !!obj, map: mapId }));
        const reached = await page.evaluate(FF[k]);
        await page.waitForSelector('#end:not(.hidden)', { timeout: 10000 });
        const e = await page.evaluate(() => ({ t: document.getElementById('endTitle').textContent, sub: document.getElementById('endSub').textContent, note: document.getElementById('endNote').textContent,
          again: document.getElementById('rematchBtn').textContent, change: document.getElementById('againBtn').classList.contains('hidden'), best: pref.ch[chal.k],
          saved: (JSON.parse(localStorage.getItem('gaugamela.prefs') || '{}').ch || {})[chal.k], kind: JSON.parse(localStorage.getItem('gaugamela.prefs') || '{}').kind }));
        R.check(e.kind === kind0, `${k}: the saved mode is still the menu's (${e.kind}), not the challenge's`);
        R.check(reached && TITLE[k].test(e.t) && e.again === 'Try again' && e.change && e.best !== undefined && e.saved === e.best,
          `${k}: ${JSON.stringify(st)}, end screen "${e.t}: ${e.sub}", "${e.note}", Try again shown, Change your army hidden, best ${e.best} remembered`);
        await page.click('#rematchBtn');
        await page.waitForFunction(k => started && !over && chal && chal.k === k && time < 5 && document.getElementById('end').classList.contains('hidden'), k, { timeout: 15000 });
        await page.evaluate(() => { countdown = 0; });
        await page.click('#concedeBtn'); await page.click('#concedeBtn');
        await page.waitForSelector('#end:not(.hidden)', { timeout: 10000 });
        const e2 = await page.evaluate(() => ({ t: document.getElementById('endTitle').textContent, best: pref.ch[chal.k] }));
        R.check(e2.t === 'Defeat' && e2.best === e.best, `${k}: Try again starts it anew; conceded, "${e2.t}", the best result stays ${e2.best}`);
        await page.click('#menuBtn');
        const m = await page.evaluate(() => ({ intro: !document.getElementById('intro').classList.contains('hidden'), started, chal, kind: KIND }));
        R.check(m.intro && !m.started && m.chal === null && m.kind === kind0, `${k}: Main menu: back on the menu, in the mode it had (${m.kind})`);
      }
      // after a reload the menu opens in the mode it had, with the best results kept
      const best = await page.evaluate(() => JSON.stringify(pref.ch));
      await page.reload();
      await page.waitForFunction(() => typeof prefsLoaded !== 'undefined' && prefsLoaded, null, { timeout: 15000 });
      const rl = await page.evaluate(() => ({ kind: KIND, best: JSON.stringify(pref.ch), saved: JSON.parse(localStorage.getItem('gaugamela.prefs') || '{}').kind }));
      R.check(rl.kind === kind0 && rl.saved === kind0 && rl.best === best, `after a reload: the menu's mode ${rl.kind} (saved ${rl.saved}, was ${kind0}), best results ${rl.best}`);
    });
    await browser.close();
  }
}

// ---------- Issue 26: a tablet, touch only ----------
// A solo Classic battle from the menu to the end screen with touch only (taps, one- and two-finger drags sent as touch
// events) in Chromium's tablet emulation (isMobile, hasTouch), upright 800 x 1100 and on its side 1024 x 768: the site
// lets the tablet play, every button on each screen is at least 44 px and not covered, a unit dragged while deploying,
// tap selects, drag draws the box, pinch zooms, two fingers pan, the minimap by tap and drag, the Order toggle (tap
// moves, tap on an enemy attacks, drag forms a line), Charge, Halt and the King's ability by button, Concede in two taps,
// the end screen, back to the menu. No mouse event reaches the field from a touch.
// WebKit (17 Dec 2026) runs the same steps and checks: taps through page.touchscreen.tap as in Chromium; WebKit has no
// CDP, so the one- and two-finger drags (the deploy drag, the box, pinch, pan, the minimap drag, the line) are touch
// PointerEvents (pointerType 'touch', one pointerId a finger) made in the page and dispatched where a finger would put
// them: pointerdown on the element under the finger, its moves and its lift on that same element (a touch pointer is
// held by the element it went down on), all bubbling to the game's own listeners on #c, #mini and the window.
if (want('tablet') && browsersFor(['chromium', 'webkit']).length) {
  out.tablet = {};
  for (const bname of browsersFor(['chromium', 'webkit'])) {
  const browser = await launch(bname);
  const ot = out.tablet[bname] = {};
  if (browser) {   // the size rule: a phone held sideways is still a phone
    console.log(`Issue 26 phone on its side, 812 x 375, ${bname}`);
    const context = await browser.newContext({ viewport: { width: 812, height: 375 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    const { page } = await newGamePage(context, site.url);
    const n = await page.evaluate(() => ({ notice: !document.getElementById('siteNotice').hidden, inert: document.getElementById('intro').inert, text: document.getElementById('siteNoticeText').textContent }));
    ot.phoneSideways = n;
    R.check(n.notice && n.inert, `a touch-only phone on its side gets the notice ("${n.text.slice(0, 38)}...")`);
    await context.close();
    console.log('');
  }
  if (browser) for (const [vw, vh] of [[800, 1100], [1024, 768]]) {
    console.log(`Issue 26 tablet, touch only, ${vw} x ${vh}, ${bname}`);
    const res = ot[`${vw}x${vh}`] = {};
    const context = await browser.newContext({ viewport: { width: vw, height: vh }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const { page, errors } = await newGamePage(context, site.url);
    try {
      // touch(type, points): the fingers now on the screen, as CDP's Input.dispatchTouchEvent takes them (finger i = point i;
      // 'touchEnd' with [] lifts every finger)
      let touch;
      if (bname === 'chromium') {
        const cdp = await context.newCDPSession(page);
        touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x: Math.round(x), y: Math.round(y), id })) });
      } else touch = (type, pts) => page.evaluate(([type, pts]) => {
        const F = window.__fingers || (window.__fingers = new Map());   // finger index -> { el, x, y, id }
        const send = (t, f, x, y, buttons) => f.el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, composed: true, view: window,
          pointerId: f.id, pointerType: 'touch', isPrimary: f.id === F.primary, clientX: x, clientY: y, screenX: x, screenY: y,
          button: t === 'pointermove' ? -1 : 0, buttons, width: 1, height: 1, pressure: buttons ? 0.5 : 0 }));
        pts = pts.map(([x, y]) => [Math.round(x), Math.round(y)]);
        if (type === 'touchEnd') { for (const [i, f] of F) { send('pointerup', f, f.x, f.y, 0); F.delete(i); } F.primary = undefined; return; }
        pts.forEach(([x, y], i) => {
          let f = F.get(i);
          if (!f) {
            if (type !== 'touchStart') return;
            f = { el: document.elementFromPoint(x, y) || document.body, x, y, id: 900 + i + 10 * (window.__fingerN = (window.__fingerN || 0) + 1) };
            if (!F.size) F.primary = f.id;
            F.set(i, f); send('pointerdown', f, x, y, 1);
          } else if (f.x !== x || f.y !== y) { f.x = x; f.y = y; send('pointermove', f, x, y, 1); }
        });
      }, [type, pts]);
      // fingers from one set of points to another (one or two fingers), in steps
      const swipe = async (from, to, steps = 10) => {
        await touch('touchStart', from);
        for (let k = 1; k <= steps; k++) await touch('touchMove', from.map(([x, y], i) => [x + (to[i][0] - x) * k / steps, y + (to[i][1] - y) * k / steps]));
        await touch('touchEnd', []);
        await page.waitForTimeout(50);
      };
      const tap = async (x, y) => { await page.touchscreen.tap(Math.round(x), Math.round(y)); await page.waitForTimeout(60); };
      const tapAt = async (sel, x, y) => {   // a tap on the button sel at (x, y), done once its click has reached it
        const n = await page.evaluate(() => { if (!window.__taps) { window.__taps = []; document.addEventListener('click', e => window.__taps.push(e.target), true); } return window.__taps.length; });
        await tap(x, y);
        await page.waitForFunction(([sel, n]) => { const el = document.querySelector(sel); return !!el && window.__taps.slice(n).some(t => el.contains(t)); }, [sel, n], { timeout: 3000, polling: 50 })
          .catch(() => { throw new Error(`a tap on ${sel} gave it no click within 3 s`); });
      };
      // a button the window has to scroll to is scrolled into view by the page itself: Playwright's scrollIntoViewIfNeeded
      // also waits for the button to stand still over two frames, which on a busy computer drawing the battle took longer
      // than its 3 s (issue 107); tapAt's wait for the click still proves the tap reached the button
      const scrollTo = sel => page.locator(sel).evaluate(el => el.scrollIntoViewIfNeeded ? el.scrollIntoViewIfNeeded(true) : el.scrollIntoView({ block: 'center' }), null, { timeout: 3000 });
      // a button tap is done when its click has reached the button (issue 107): the browser makes the click from the
      // touch after page.touchscreen.tap returns and hands it to the page with the next frame, so on a busy computer a
      // check read 60 ms later could still see the state from before the tap
      // a button that the HUD shows at its next refresh (every 0.15 s of frames, as #orderBtn after a tap selects a unit)
      // is waited for first, up to 3 s: in WebKit the tap's selection could reach the page just before that refresh
      const tapEl = async sel => {
        await page.waitForSelector(sel, { state: 'visible', timeout: 3000 }).catch(() => { throw new Error(sel + ' not shown within 3 s'); });
        await scrollTo(sel); const b = await page.locator(sel).boundingBox(); if (!b) throw new Error(sel + ' not on screen');
        await tapAt(sel, b.x + b.width / 2, b.y + b.height / 2);
      };
      // every visible button inside sel: its size, and whether a tap at its middle reaches it (only those in the window)
      const targets = (sel) => page.evaluate(sel => {
        const small = [], covered = []; let n = 0;
        for (const b of document.querySelectorAll(sel)) {
          const r = b.getBoundingClientRect();
          if (!r.width || !r.height || getComputedStyle(b).visibility === 'hidden') continue;
          n++;
          if (r.width < 44 - 0.01 || r.height < 44 - 0.01) small.push(`${b.id || b.textContent.trim().slice(0, 18)} ${Math.round(r.width)}x${Math.round(r.height)}`);
          b.scrollIntoView({ block: 'center', inline: 'center' });   // a button the window has to scroll to: tested where a finger finds it
          const q = b.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2;
          if (x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight) { const e = document.elementFromPoint(x, y); if (!e || !b.contains(e)) covered.push(b.id || b.textContent.trim().slice(0, 18)); }
        }
        return { n, small, covered };
      }, sel);
      const sizeCheck = async (what, sel) => {
        const t = await targets(sel); res[what] = t;
        R.check(t.n > 0 && !t.small.length && !t.covered.length, `${what}: ${t.n} buttons, all at least 44 px` + (t.small.length ? `; SMALL: ${t.small.join(', ')}` : '') + (t.covered.length ? `; COVERED: ${t.covered.join(', ')}` : ''));
      };
      const fieldMouse = () => page.evaluate(() => window.__ev.filter(e => e.type === 'mousedown' && e.target && e.target.id === 'c').length);

      const s0 = await page.evaluate(() => ({ notice: !document.getElementById('siteNotice').hidden, inert: document.getElementById('intro').inert,
        touch: document.body.classList.contains('touch'), fine: matchMedia('(any-pointer: fine)').matches }));
      res.start = s0;
      R.check(!s0.notice && !s0.inert && s0.touch && !s0.fine, `touch-only tablet gets the game (no site notice), touch layout on`);
      // the menu: Classic, abilities on (for the King's button), then Play
      await tapEl('#modeSeg button[data-kind="classic"]');
      if (!(await page.evaluate(() => !!(pref.xc & 1)))) await tapEl('#exSeg button[data-ex="1"]');
      await sizeCheck('menu', '#intro button');
      const menu = await page.evaluate(() => ({ kind: KIND, ab: !!(pref.xc & 1) }));
      R.check(menu.kind === 'classic' && menu.ab, `menu by tap: Classic, abilities on`);
      await tapEl('#startBtn');
      await page.waitForSelector('#setup:not(.hidden)', { timeout: 5000 });
      await sizeCheck('muster', '#setup button');
      await tapEl('#nextBtn');
      await page.waitForFunction(() => deploying, null, { timeout: 5000 });
      await sizeCheck('deploy', '#deploy button');
      // deploy: drag one of my units inside the zone with a finger
      const d0 = await page.evaluate(() => { const r = regs.find(r => mine(r)); const [sx, sy] = toScreen(r.x, r.y); return { id: r.id, x: r.x, y: r.y, sx, sy }; });
      await swipe([[d0.sx, d0.sy]], [[d0.sx + 40, d0.sy - 20]]);
      const d1 = await page.evaluate(id => { const r = byId.get(id); return { x: r.x, y: r.y, f: setup.spec.f }; }, d0.id);
      res.deployDrag = Math.round(Math.hypot(d1.x - d0.x, d1.y - d0.y));
      R.check(res.deployDrag > 10 && d1.f === 'custom', `deploy: a unit dragged ${res.deployDrag} by finger, positions now custom`);
      // a second finger while a unit is being placed: the unit stays where the first finger left it, the view zooms
      const p0 = await page.evaluate(id => { const r = byId.get(id); const [sx, sy] = toScreen(r.x, r.y); return { sx, sy, z: cam.z }; }, d0.id);
      await touch('touchStart', [[p0.sx, p0.sy]]);
      await touch('touchMove', [[p0.sx + 10, p0.sy]]);
      await touch('touchStart', [[p0.sx + 10, p0.sy], [p0.sx + 110, p0.sy]]);
      await touch('touchMove', [[p0.sx - 40, p0.sy], [p0.sx + 160, p0.sy]]);
      const placed = await page.evaluate(id => { const r = byId.get(id); return { x: r.x, y: r.y, drag: !!deployDrag, z: cam.z }; }, d0.id);
      await touch('touchEnd', []);
      await page.waitForTimeout(50);
      const after = await page.evaluate(id => { const r = byId.get(id); return { x: r.x, y: r.y, drag: !!deployDrag }; }, d0.id);
      R.check(!placed.drag && !after.drag && placed.z > p0.z && after.x === placed.x && after.y === placed.y,
        `deploy: a second finger ends the unit's drag (it stays put) and the fingers zoom ${p0.z.toFixed(2)} to ${placed.z.toFixed(2)}`);
      await tapEl('#readyBtn');
      await page.waitForFunction(() => started && !deploying && countdown <= 0, null, { timeout: 15000 });
      // the battle stands still while the checks run (solo has no pause button yet: that is Space)
      await page.evaluate(() => { paused = true; });
      const mid = await page.evaluate(() => {
        const u = regs.filter(r => r.alive && mine(r) && !r.wait && !r.hero)[0];
        cam.x = flipped() ? WORLD.w - u.x : u.x; cam.y = flipped() ? WORLD.h - u.y : u.y; cam.z = 1.2; clampCam();
        const [sx, sy] = toScreen(u.x, u.y); return { id: u.id, sx, sy };
      });
      // tap selects; a tap on open ground clears the selection
      await tap(mid.sx, mid.sy);
      const sel1 = await page.evaluate(id => selected.size === 1 && selected.has(byId.get(id)), mid.id);
      // with abilities on the bar is already shown before the tap, holding only the King's button; the unit orders
      // appear at the HUD's next refresh (every 0.15 s of frames), so wait for them, not for the bar (issue 83)
      await page.waitForFunction(() => !document.getElementById('orders').classList.contains('hidden')
        && !document.querySelector('#orders button[data-order="charge"]').classList.contains('hidden'), null, { timeout: 3000 });
      await sizeCheck('battle', 'body > button, #orders button, #chat button');
      R.check(res.battle.n >= 9, `battle: the order bar's ${res.battle.n - 3} buttons with Halt and Order, Concede, Keys and Sound checked`);
      // the help folds behind its button on touch screens and names the gestures
      await tapEl('#helpBtn');
      const help = await page.evaluate(() => { const t = document.querySelector('#help .tonly'); return !!t && t.getClientRects().length > 0 && /two fingers/.test(t.textContent); });
      await tapEl('#helpBtn');
      const helpShut = await page.evaluate(() => !document.getElementById('help').classList.contains('show') && !document.getElementById('help').getClientRects().length);
      R.check(help && helpShut, `the help opens by tap with the touch gestures, and closes`);
      // drag draws the box: everything of mine inside it
      await tap(mid.sx, Math.max(60, mid.sy - 260));
      const none = await page.evaluate(() => selected.size);
      await swipe([[20, mid.sy - 120]], [[vw - 20, mid.sy + 120]]);
      const box = await page.evaluate(() => ({ n: selected.size, all: [...selected].every(mine) }));
      res.select = { tap: sel1, cleared: none === 0, box: box.n };
      R.check(sel1 && none === 0 && box.n >= 2 && box.all, `tap selects one unit, a tap on open ground clears, a drag box selects ${box.n} of my units`);
      // pinch zooms around the fingers, two fingers pan
      const z0 = await page.evaluate(() => cam.z / 2);
      await page.evaluate(z => { cam.z = z; clampCam(); }, z0);
      const c0 = await page.evaluate(() => ({ z: cam.z, x: cam.x, y: cam.y }));
      await swipe([[vw / 2 - 60, vh / 2], [vw / 2 + 60, vh / 2]], [[vw / 2 - 120, vh / 2], [vw / 2 + 120, vh / 2]]);
      const c1 = await page.evaluate(() => ({ z: cam.z, x: cam.x, y: cam.y, sel: selected.size }));
      await swipe([[vw / 2 - 60, vh / 2], [vw / 2 + 60, vh / 2]], [[vw / 2 + 40, vh / 2 + 80], [vw / 2 + 160, vh / 2 + 80]]);
      const c2 = await page.evaluate(() => ({ z: cam.z, x: cam.x, y: cam.y, sel: selected.size }));
      res.pinch = { z0: c0.z, z1: c1.z, pan: [c2.x - c1.x, c2.y - c1.y] };
      const zr = c1.z / c0.z, px = (c2.x - c1.x) * c2.z, py = (c2.y - c1.y) * c2.z;
      R.check(Math.abs(zr - 2) < 0.05 && Math.abs(c1.x - c0.x) < 1 && c1.sel === box.n, `pinch to twice the spread zooms ${c0.z.toFixed(2)} to ${c1.z.toFixed(2)} about the fingers' middle; selection kept`);
      R.check(Math.abs(px + 100) < 3 && Math.abs(py + 80) < 3 && c2.sel === box.n, `two fingers moved (100, 80) pan the view by (${Math.round(-px)}, ${Math.round(-py)}) screen pixels; selection kept`);
      // the minimap: a tap and a drag move the camera
      const mm = await page.locator('#mini').boundingBox();
      let mini = null;
      if (mm) {
        await tap(mm.x + mm.width * 0.25, mm.y + mm.height * 0.5);
        const a = await page.evaluate(() => [cam.x / WORLD.w, cam.y / WORLD.h]);
        await swipe([[mm.x + mm.width * 0.25, mm.y + mm.height * 0.5]], [[mm.x + mm.width * 0.75, mm.y + mm.height * 0.3]]);
        const b = await page.evaluate(() => [cam.x / WORLD.w, cam.y / WORLD.h, selected.size]);
        mini = { tap: a, drag: b };
        if (!(Math.abs(a[0] - 0.25) < 0.03)) R.info("minimap tap point shows " + await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e.id || e.tagName); }, [mm.x + mm.width * 0.25, mm.y + mm.height * 0.5]));
        R.check(Math.abs(a[0] - 0.25) < 0.03 && Math.abs(a[1] - 0.5) < 0.03 && Math.abs(b[0] - 0.75) < 0.03 && Math.abs(b[1] - 0.3) < 0.03 && b[2] === box.n,
          `minimap: tap moves the view to (${a.map(v => v.toFixed(2)).join(', ')}), drag to (${b.slice(0, 2).map(v => v.toFixed(2)).join(', ')}); selection kept`);
      } else R.check(false, 'minimap shown in battle');
      res.mini = mini;
      // Order on: a tap moves, a tap on an enemy attacks, a drag forms a line
      const u = await page.evaluate(id => {
        const u = byId.get(id); selected.clear(); selected.add(u);
        cam.x = flipped() ? WORLD.w - u.x : u.x; cam.y = flipped() ? WORLD.h - u.y : u.y; cam.z = 1.2; clampCam();
        const [sx, sy] = toScreen(u.x, u.y); updateHud(); return { sx, sy };
      }, mid.id);
      // select it by tap (the selection above was set to bring it to the middle; a tap is how a player does it)
      await tap(mid.sx, Math.max(60, mid.sy - 260)); await tap(u.sx, u.sy);
      await tapEl('#orderBtn');
      const on = await page.evaluate(() => document.getElementById('orderBtn').getAttribute('aria-pressed') === 'true');
      await tap(u.sx, u.sy - 120);
      const mv = await page.evaluate(id => { const r = byId.get(id); return { d: Math.hypot(r.tx - r.x, r.ty - r.y), sel: selected.size }; }, mid.id);
      R.check(on && mv.d > 40 && mv.sel === 1, `Order on: a tap orders the unit ${Math.round(mv.d)} away and keeps it selected`);
      const en = await page.evaluate(() => {
        const e = regs.find(r => r.alive && r.team !== myTeam() && !r.wait && !r.flee);
        cam.x = flipped() ? WORLD.w - e.x : e.x; cam.y = flipped() ? WORLD.h - e.y : e.y; clampCam();
        const [sx, sy] = toScreen(e.x, e.y); return { id: e.id, sx, sy };
      });
      await tap(en.sx, en.sy);
      const att = await page.evaluate(([a, e]) => byId.get(a).target === byId.get(e), [mid.id, en.id]);
      R.check(att, `Order on: a tap on an enemy unit attacks it`);
      // a line: three units (by box with Order off), then a drag with Order on
      const three = await page.evaluate(() => {
        const a = regs.filter(r => r.alive && mine(r) && !r.wait && !r.hero).slice(0, 3);
        const x = a.reduce((s, r) => s + r.x, 0) / 3, y = a.reduce((s, r) => s + r.y, 0) / 3;
        cam.x = flipped() ? WORLD.w - x : x; cam.y = flipped() ? WORLD.h - y : y; cam.z = 0.6; clampCam();
        return { ids: a.map(r => r.id), pts: a.map(r => toScreen(r.x, r.y)) };
      });
      await tapEl('#orderBtn');
      const xs = three.pts.map(p => p[0]), ys = three.pts.map(p => p[1]);
      await swipe([[Math.min(...xs) - 25, Math.min(...ys) - 25]], [[Math.max(...xs) + 25, Math.max(...ys) + 25]]);
      const got = await page.evaluate(ids => ids.every(id => selected.has(byId.get(id))), three.ids);
      await tapEl('#orderBtn');
      await swipe([[vw / 2 - 150, vh / 2 - 150]], [[vw / 2 + 150, vh / 2 - 150]], 12);
      const line = await page.evaluate(ids => [...selected].map(r => [r.tx, r.ty, r.tfacing]), three.ids);
      let spread = 0; for (const a of line) for (const b of line) spread = Math.max(spread, Math.hypot(a[0] - b[0], a[1] - b[1]));
      const fd = Math.round(((line[0] || [])[2] || 0) * 180 / Math.PI) + (await page.evaluate(() => flipped() ? 180 : 0));
      const faceDeg = ((fd + 540) % 360) - 180;
      res.line = { n: line.length, spread: Math.round(spread), faceDeg };
      R.check(got && line.length >= 3 && spread > 60 && Math.abs(faceDeg) < 10, `Order on: a drag lines up ${line.length} units ${Math.round(spread)} long, facing the drag (${faceDeg}°)`);
      // Halt, Charge and the King's ability by button
      await tapEl('[data-order="halt"]');
      const halted = await page.evaluate(() => [...selected].every(r => r.tx === r.x && r.ty === r.y && !r.target));
      await tapEl('[data-order="charge"]');
      const charged = await page.evaluate(() => [...selected].some(r => r.chargeOrder));
      await tapEl('#abBtn');
      const ab = await page.evaluate(() => { const h = regs.find(r => r.hero && mine(r)); return (h.abT || 0) > time; });
      res.buttons = { halted, charged, ab };
      R.check(halted && charged && ab, `buttons: Halt stops the units, Charge orders a charge, the King's ability is used` + (halted && charged && ab ? '' : ' ' + JSON.stringify(res.buttons)));
      // Order on, then the selected unit routs: the selection is empty, so Order turns off and a tap selects again
      const lock = await page.evaluate(() => {
        const a = regs.filter(r => r.alive && mine(r) && !r.wait && !r.hero && !r.flee);
        const u = a[0], v = a[a.length - 1];
        cam.x = flipped() ? WORLD.w - v.x : v.x; cam.y = flipped() ? WORLD.h - v.y : v.y; cam.z = 1.2; clampCam();
        const [sx, sy] = toScreen(v.x, v.y); return { u: u.id, v: v.id, sx, sy };
      });
      if (await page.evaluate(() => tch.order)) await tapEl('#orderBtn');   // Order off: taps select
      await tap(lock.sx, lock.sy - 260); await page.evaluate(id => { const r = byId.get(id); cam.x = flipped() ? WORLD.w - r.x : r.x; cam.y = flipped() ? WORLD.h - r.y : r.y; clampCam(); }, lock.u);
      await tap(vw / 2, vh / 2);
      const uSel = await page.evaluate(id => selected.size === 1 && selected.has(byId.get(id)), lock.u);
      if (!(await page.evaluate(() => tch.order))) await tapEl('#orderBtn');
      const onNow = await page.evaluate(() => tch.order && document.getElementById('orderBtn').getAttribute('aria-pressed') === 'true');
      await page.evaluate(id => { const r = byId.get(id); r.flee = true; r.morale = 0; updateHud(); }, lock.u);
      await page.waitForTimeout(200);
      const offNow = await page.evaluate(() => !tch.order);
      const vs = await page.evaluate(id => { const r = byId.get(id); cam.x = flipped() ? WORLD.w - r.x : r.x; cam.y = flipped() ? WORLD.h - r.y : r.y; clampCam(); const [sx, sy] = toScreen(r.x, r.y); return { sx, sy }; }, lock.v);
      await tap(vs.sx, vs.sy);
      const reSel = await page.evaluate(id => selected.size === 1 && selected.has(byId.get(id)) && document.getElementById('orderBtn').getAttribute('aria-pressed') === 'false', lock.v);
      res.orderLock = { uSel, onNow, offNow, reSel };
      R.check(uSel && onNow && offNow && reSel, `Order on and the selected unit routs: Order turns off by itself and a tap selects another unit` + (uSel && onNow && offNow && reSel ? "" : " " + JSON.stringify(res.orderLock)));
      // Order left on at the end of the battle (checked in the next battle)
      if (!(await page.evaluate(() => tch.order))) await tapEl('#orderBtn');
      const orderAtEnd = await page.evaluate(() => tch.order);
      const fm = await fieldMouse(); res.fieldMouse = fm;
      R.check(fm === 0, `no mouse event reached the field from a touch (${fm})`);
      // Concede in two taps: the end screen, then the menu
      await page.evaluate(() => { paused = false; });
      // the two taps must land within 3 s of each other (the button's own window): tap the same spot twice, not through
      // tapEl's waits for a still button, which on a busy computer took longer than that (issue 107)
      await scrollTo('#concedeBtn');
      const cb = await page.locator('#concedeBtn').boundingBox(); if (!cb) throw new Error('#concedeBtn not on screen');
      await tapAt('#concedeBtn', cb.x + cb.width / 2, cb.y + cb.height / 2); await tapAt('#concedeBtn', cb.x + cb.width / 2, cb.y + cb.height / 2);
      await page.waitForSelector('#end:not(.hidden)', { timeout: 10000 });
      const end = await page.evaluate(() => ({ over, winner, title: document.querySelector('#end h1, #end h2')?.textContent || '', report: (document.getElementById('endReport') || {}).textContent?.length || 0 }));
      await sizeCheck('end screen', '#end button');
      await tapEl('#menuBtn');
      const back = await page.waitForSelector('#intro:not(.hidden)', { timeout: 10000 }).then(() => true, () => false);
      res.end = { ...end, back };
      R.check(end.over && end.winner === 1 && end.report > 0 && back, `Concede by two taps ends the battle ("${end.title}", report shown), Main menu by tap`);
      // a new battle starts with Order off, even though it was on when the last one ended
      await tapEl('#startBtn'); await page.waitForSelector('#setup:not(.hidden)', { timeout: 5000 });
      await tapEl('#nextBtn'); await page.waitForFunction(() => deploying, null, { timeout: 5000 });
      await tapEl('#readyBtn'); await page.waitForFunction(() => started && !deploying, null, { timeout: 15000 });
      const fresh = await page.evaluate(() => { paused = true; const r = regs.find(r => mine(r) && r.alive && !r.wait); selected.clear(); selected.add(r); updateHud(); return { order: tch.order, pressed: document.getElementById('orderBtn').getAttribute('aria-pressed') }; });
      res.nextBattle = { orderAtEnd, ...fresh };
      R.check(orderAtEnd && !fresh.order && fresh.pressed === 'false', `a new battle starts with Order off (it was on when the last one ended)`);
    } catch (e) { R.check(false, `tablet ${vw} x ${vh} stopped: ${e.message.split('\n')[0]}`); }
    const h = await pageHealth(page).catch(() => ({ errors: 1, lastError: 'page gone' }));
    R.check(!errors.length && !h.errors && !h.errorBox, `tablet ${vw} x ${vh}: no console or script errors` + (errors.length || h.errors ? ': ' + errors.concat(h.lastError || []).join(' | ') : ''));
    await context.close();
    console.log('');
  }
  if (browser) await browser.close();
  }
}

// ---------- Issue 117: installed as an app, solo without a connection (window-less Chromium) ----------
// Two builds of the site, A (this one) and B (the same with a mark in the page), each served by tests/serve.mjs in turn
// on the same port, so the browser sees one site: A is opened and its service worker keeps the page; the network is
// switched off (the context offline and the server stopped), the page starts from the kept copy and a solo battle plays
// to the end; the online buttons are off with the note. Then B is served and the network is on again: the next start
// shows B (network first), and a second offline start shows B from the renewed copy.
if (want('offline') && browsersFor(['chromium']).length) {
  console.log('Issue 117 installed app and solo play offline, chromium');
  const res = out.offline = {};
  const browser = await launch('chromium');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fok-offline-'));
  let server = null;
  // The page-view count (issue 30) is a POST /v, which cannot reach the site while offline: that failure, and the
  // browser's console line for it (one each), are by design. Every other error still counts.
  const vOffline = errs => {
    const isV = e => /^request failed: http:\/\/localhost:\d+\/v net::ERR_INTERNET_DISCONNECTED$/.test(e);
    let n = errs.filter(isV).length;
    const keep = errs.filter(e => !isV(e) && !(e === 'console: Failed to load resource: net::ERR_INTERNET_DISCONNECTED' && n-- > 0));
    errs.length = 0; errs.push(...keep);
  };
  if (browser) try {
    const port = Number(new URL(site.url).port) + 7, url = `http://localhost:${port}/`;
    const distA = path.join(tmp, 'a'), distB = path.join(tmp, 'b');
    build({ dist: distA });
    const game = fs.readFileSync(path.join(SITE_DIR, '..', 'gaugamela-poc', 'index.html'), 'utf8');
    build({ src: (fs.writeFileSync(path.join(tmp, 'b.html'), game.replace('<script>', '<p id="buildB" hidden>B</p>\r\n<script>')), path.join(tmp, 'b.html')), dist: distB });
    server = await startServer(port, distA);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const { page, errors } = await newGamePage(context, url);
    // the app: the manifest the page links, its icons, and the service worker once the page has loaded
    const man = await page.evaluate(async () => {
      const href = document.querySelector('link[rel="manifest"]').href;
      const m = await (await fetch(href)).json();
      const icons = [];
      for (const i of m.icons) { const r = await fetch(i.src); icons.push([i.sizes, r.status, r.headers.get('content-type')]); }
      return { href, name: m.name, display: m.display, start: m.start_url, icons };
    });
    res.manifest = man;
    R.check(man.name === 'Field of Kings' && man.display === 'standalone' && man.start === '/' && man.icons.length === 3 && man.icons.every(i => i[1] === 200 && /^image\//.test(i[2])),
      `manifest ${man.href.replace(url, '/')}: "${man.name}", ${man.display}, icons ${man.icons.map(i => i[0] + ' ' + i[2]).join(', ')}`);
    const s0 = Date.now();
    const reg = await page.evaluate(async () => {
      const r = await Promise.race([navigator.serviceWorker.ready, new Promise(ok => setTimeout(ok, 20000))]);
      if (!r) return null;
      const keys = [];
      for (const n of await caches.keys()) for (const q of await (await caches.open(n)).keys()) keys.push(new URL(q.url).pathname);
      return { scope: r.scope, script: r.active && r.active.scriptURL, keys };
    });
    res.registered = reg && { ...reg, after: Date.now() - s0 };
    R.check(reg && reg.scope === url && /\/sw\.js$/.test(reg.script) && ['/', '/fonts/cinzel-latin.woff2', '/fonts/inter-latin.woff2', '/manifest.webmanifest'].every(k => reg.keys.includes(k)),
      `service worker registered (scope ${reg && reg.scope.replace(url, '/')}) ${res.registered ? res.registered.after : '-'} ms after the check began; kept: ${reg ? reg.keys.join(', ') : 'nothing'}`);
    // a page of the site that the worker controls still reaches /lobbies on the network (the server answers 404 here)
    await page.reload(); await page.waitForFunction(() => window.__stats && document.querySelector('#modeSeg button'));
    const lob = await page.evaluate(async () => ({ ctl: !!navigator.serviceWorker.controller, st: (await fetch('/lobbies')).status }));
    R.check(lob.ctl && lob.st === 404, `a controlled page's GET /lobbies goes to the server (status ${lob.st})`);
    // Set aside, by exact text and nothing else: that 404 (the local server has no list) and its console line; and
    // Chromium's own fetches of the manifest's three icons for the newly controlled page, which it reports as
    // ERR_ABORTED (seen in every run; waiting for them before the reload did not help: none had started by then).
    await page.waitForTimeout(300);
    const l404 = [`HTTP 404: ${url}lobbies`, 'console: Failed to load resource: the server responded with a status of 404 (Not Found)',
      ...['favicon.svg', 'icon-192.png', 'icon-512.png'].map(f => `request failed: ${url}${f} net::ERR_ABORTED`)];
    const rest = errors.filter(e => !l404.includes(e));
    R.check(!rest.length, 'online, before going offline: no errors besides the /lobbies 404 and the icon fetches' + (rest.length ? ': ' + rest.join(' | ') : ''));
    errors.length = 0;

    // offline: the context has no network and the server is gone
    await new Promise(r => { server.closeAllConnections?.(); server.close(r); }); server = null;
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => window.__stats && document.querySelector('#modeSeg button'), null, { timeout: 15000 });
    const off = await page.evaluate(() => ({
      online: navigator.onLine, note: getComputedStyle(document.getElementById('siteOffline')).display !== 'none' && document.getElementById('siteOffline').textContent,
      host: document.getElementById('hostBtn').disabled, join: document.getElementById('joinBtn').disabled, find: document.getElementById('findBtn').disabled,
      fonts: [...document.fonts].filter(f => f.status !== 'error').length, B: !!document.getElementById('buildB'), build: window.__BUILD,
    }));
    await page.evaluate(async () => { await document.fonts.load('600 20px Cinzel'); await document.fonts.load('400 14px Inter'); });
    const fontsOk = await page.evaluate(() => document.fonts.check('600 20px Cinzel') && document.fonts.check('400 14px Inter'));
    res.offline = { ...off, fontsOk };
    R.check(!off.online && !off.B, `offline start: the kept page (build ${off.build}) starts with no network`);
    R.check(off.note && off.host && off.join && off.find, `offline: Host, Join and Find are off, note "${off.note}"`);
    R.check(fontsOk, 'offline: both fonts load from the kept copy');
    const s1 = Date.now();
    await toBattle(page, 'classic');
    const r = await finishBattle(page);
    await page.waitForSelector('#end:not(.hidden)', { timeout: 20000 });
    // the page-view count (issue 30), a POST /v that cannot reach the site while offline, fails by design and is ignored
    vOffline(errors);
    res.battle = { time: Math.round(r.time), winner: r.winner, real: Date.now() - s1, errors: errors.slice() };
    R.check(r.over && !errors.length, `offline: a solo Classic battle of ${Math.round(r.time)} s to the end screen` + (errors.length ? '; errors: ' + errors.join(' | ') : ', no errors'));
    await page.click('#menuBtn');

    // build B is served and the network is back: the next start shows B
    server = await startServer(port, distB);
    await context.setOffline(false);
    await page.waitForFunction(() => navigator.onLine && getComputedStyle(document.getElementById('siteOffline')).display === 'none' && !document.getElementById('hostBtn').disabled, null, { timeout: 5000 });
    R.check(true, 'back online: the note hides and the online buttons are on again');
    await page.close();
    const { page: p2, errors: e2 } = await newGamePage(context, url);
    const nb = await p2.evaluate(() => !!document.getElementById('buildB'));
    R.check(nb, `next online start after a new build: the new build is shown (${nb ? 'B' : 'still A'})`);
    // its worker (or the renewed copy) keeps B, so an offline start now shows B too
    await p2.waitForFunction(async () => { const h = await caches.match('/'); return h && (await h.text()).includes('id="buildB"'); }, null, { timeout: 20000, polling: 250 });
    await new Promise(r => { server.closeAllConnections?.(); server.close(r); }); server = null;
    await context.setOffline(true);
    await p2.reload();
    await p2.waitForFunction(() => window.__stats && document.querySelector('#modeSeg button'), null, { timeout: 15000 });
    const nb2 = await p2.evaluate(() => !!document.getElementById('buildB'));
    await p2.waitForTimeout(300);
    vOffline(e2);
    R.check(nb2 && !e2.length, `offline start after that: the new build from the renewed copy` + (e2.length ? '; errors: ' + e2.join(' | ') : ''));
    res.newBuild = { online: nb, offline: nb2 };
    await context.close();
  } catch (e) { R.check(false, `offline stopped: ${e.message.split('\n')[0]}`); }
  if (server) await new Promise(r => { server.closeAllConnections?.(); server.close(r); });
  if (browser) await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('');
}

// ---------- issue 131: the page for strangers, /about ----------
if (want('aboutpage') && browsersFor(['chromium']).length) {
  out.aboutpage = {};
  console.log('/about, the page for strangers: 1366 x 768, 820 x 600 and a phone, Play leads to the menu (Chromium)');
  const browser = await chromium.launch();
  const home = await fetch(site.url).then(r => r.headers.get('content-security-policy'));
  for (const [w, h, phone] of [[1366, 768, false], [820, 600, false], [390, 844, true]]) {
    const context = await browser.newContext({ viewport: { width: w, height: h }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
    const page = await context.newPage();
    const errors = [], asked = [];
    page.on('pageerror', e => errors.push('page error: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push('console: ' + m.text()); });
    page.on('requestfailed', r => errors.push('request failed: ' + r.url()));
    page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
    context.on('request', r => asked.push(new URL(r.url())));
    const res = await page.goto(site.url + 'about');
    await page.waitForLoadState('load');
    for (let y = 0; y < 6000; y += h) { await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(60); }   // the lazy pictures
    await page.waitForFunction(() => [...document.images].every(i => i.complete), null, { timeout: 10000 }).catch(() => {});
    const d = await page.evaluate(() => ({
      title: document.title, h1: document.querySelector('h1').textContent,
      imgs: [...document.querySelectorAll('.shots img')].map(i => [i.naturalWidth, i.naturalHeight, i.getBoundingClientRect().width]),
      wide: document.documentElement.scrollWidth - innerWidth, scripts: document.scripts.length,
      play: [...document.querySelectorAll('a.play')].map(a => { const r = a.getBoundingClientRect(); return [a.getAttribute('href'), Math.round(r.width), Math.round(r.height)]; }),
      fonts: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family).sort().join(','),
      text: document.body.innerText,
    }));
    const csp = res.headers()['content-security-policy'];
    const own = asked.every(u => u.host === new URL(site.url).host);
    out.aboutpage[w + 'x' + h] = { status: res.status(), wide: d.wide, imgs: d.imgs.length, requests: asked.length, fonts: d.fonts, errors: errors.slice() };
    R.check(res.status() === 200 && d.title.startsWith('Field of Kings') && d.h1 === 'Field of Kings' && d.scripts === 0,
      `${w} x ${h}: /about answers ${res.status()}, "${d.title}", no script on the page`);
    R.check(csp && csp === home, `${w} x ${h}: the same content policy as the game page`);
    R.check(d.imgs.length === 6 && d.imgs.every(([a, b, cw]) => a === 960 && b === 540 && cw > 0 && cw <= w),
      `${w} x ${h}: six pictures from the game shown (960 x 540, ${d.imgs.map(i => Math.round(i[2])).join('/')} px wide)`);
    R.check(d.wide <= 0, `${w} x ${h}: nothing wider than the window (${d.wide} px over)`);
    R.check(/free to play/.test(d.text) && /Host/.test(d.text) && /send your friends the link/i.test(d.text) && /No cookies, no tracking/.test(d.text) && /daily totals only/.test(d.text),
      `${w} x ${h}: it says what the game is, how to play with friends, what it costs and the privacy sentence`);
    R.check(own && !errors.length && /Cinzel/.test(d.fonts) && /Inter/.test(d.fonts),
      `${w} x ${h}: ${asked.length} requests, all to its own site; fonts ${d.fonts}; no console or script error${errors.length ? ': ' + errors[0] : ''}`);
    R.check(d.play.length === 2 && d.play.every(([href, pw, ph]) => href === '/' && ph >= 44 && pw >= 44), `${w} x ${h}: two Play buttons to /, at least 44 px (${d.play.map(p => p[1] + ' x ' + p[2]).join(', ')})`);
    // Play: the top button leads to the game's menu (a phone gets the game's notice there instead, as on any visit)
    await page.evaluate(() => scrollTo(0, 0));
    if (phone) await page.tap('header a.play'); else await page.click('header a.play');
    await page.waitForURL(site.url, { timeout: 10000 });
    const where = await page.waitForFunction(phone => phone ? !document.getElementById('siteNotice').hidden : !document.getElementById('intro').classList.contains('hidden') && document.querySelector('#modeSeg button'),
      phone, { timeout: 15000 }).then(() => true, () => false);
    R.check(where, `${w} x ${h}: Play opens the game at ${new URL(page.url()).pathname}${phone ? ', which shows a phone its notice' : ', its main menu'}`);
    await context.close();
  }
  await browser.close();
  console.log('');
}

// ---------- About this game (issue 30): it says what the site counts, fits the window, and the page sends nothing for it ----------
if (want('about') && browsersFor(['chromium']).length) {
  out.about = {};
  console.log('About this game: the visitor counts sentence, at 1366 x 768 and 820 x 600 (Chromium)');
  const browser = await chromium.launch();
  for (const [w, h] of [[1366, 768], [820, 600]]) {
    const context = await browser.newContext({ viewport: { width: w, height: h } });
    const asked = [], posted = [];
    context.on('request', r => { const u = new URL(r.url()); asked.push(u); if (u.pathname === '/v') posted.push([r.method(), r.postData()]); });
    const v0 = site.views();
    const { page, errors } = await newGamePage(context, site.url);
    await page.waitForTimeout(300);
    await page.click('#siteAboutBtn');
    const d = await page.evaluate(() => {
      const dlg = document.getElementById('siteAbout'), r = dlg.getBoundingClientRect(), close = dlg.querySelector('[data-act="close"]').getBoundingClientRect();
      return { open: dlg.open, text: dlg.innerText, top: r.top, bottom: r.bottom, left: r.left, right: r.right, closeBottom: close.bottom, scroll: dlg.scrollHeight - dlg.clientHeight };
    });
    const counts = /The site counts page visits, games hosted, friends joining and battles played, as daily totals only\. Nothing about you is kept\./.test(d.text);
    const fits = d.top >= 0 && d.left >= 0 && d.right <= w && d.bottom <= h;
    await page.click('#siteAbout [data-act="close"]');
    const closed = await page.evaluate(() => !document.getElementById('siteAbout').open);
    const own = asked.every(u => u.host === new URL(site.url).host), stats = asked.some(u => u.pathname === '/stats');
    const oneView = posted.length === 1 && posted[0][0] === 'POST' && !posted[0][1] && site.views() - v0 === 1;
    out.about[w + 'x' + h] = { counts, fits, closed, requests: asked.length, own, scroll: d.scroll, views: posted.length };
    R.check(d.open && counts && /no cookies, no tracking/.test(d.text), `${w} x ${h}: the About dialog opens and says what is counted (and still: no cookies, no tracking)`);
    R.check(fits && d.closeBottom <= h && closed, `${w} x ${h}: it fits the window (${Math.round(d.top)} to ${Math.round(d.bottom)} of ${h}, inner scroll ${d.scroll}) and Close closes it`);
    R.check(own && !stats && !errors.length, `${w} x ${h}: the page asked only its own site (${asked.length} requests), never /stats; no errors${errors.length ? ': ' + errors[0] : ''}`);
    R.check(oneView, `${w} x ${h}: one page view sent, a POST /v with no body (${posted.length} sent, ${site.views() - v0} counted)`);
    await context.close();
  }
  // /v failing (refused by the network, or a 500) changes nothing: no error, the menu and a battle work as before
  for (const how of ['abort', 'status 500']) {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await context.route('**/v', r => how === 'abort' ? r.abort('failed') : r.fulfill({ status: 500, body: '' }));
    const { page, errors } = await newGamePage(context, site.url);
    await page.waitForTimeout(300);
    // the browser's own notes about the failed /v (its request, its status, "Failed to load resource") are expected
    const own = errors.filter(e => !/\/v\b/.test(e) && !/^console: Failed to load resource/.test(e));
    const res = await toBattle(page, 'classic').then(() => 'ok', e => 'failed: ' + e.message);
    const hp = await pageHealth(page);
    R.check(res === 'ok' && !own.length && hp.errors === 0 && !hp.errorBox, `/v ${how}: the menu and a battle work as before, no page error (${res}${own.length ? ', ' + own[0] : ''})`);
    await context.close();
  }
  await browser.close();
}

// ---------- issue 130: battles started and finished ----------
if (want('battles') && browsersFor(['chromium']).length) {
  out.battles = {};
  console.log('Battle counts (issue 130): one POST /b when a battle starts and one when its end screen shows, on the page that runs it (Chromium)');
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const sent = [];   // every request to /b: method, key, body
  context.on('request', r => { const u = new URL(r.url()); if (u.pathname === '/b') sent.push([r.method(), u.search.slice(1), r.postData()]); });
  const { page, errors } = await newGamePage(context, site.url);
  await page.waitForTimeout(300);
  const b0 = site.battles().length;
  const since = async (n0, ms = 400) => { await page.waitForTimeout(ms); return sent.slice(n0).map(s => s[1]); };
  const ended = () => page.waitForFunction(() => over && !document.getElementById('end').classList.contains('hidden'), null, { timeout: 15000 });
  // a solo Classic battle played to the end: one started, one finished; the rematch is a new battle
  let n0 = sent.length;
  await toBattle(page, 'classic');
  const s1 = await since(n0);
  const r = await finishBattle(page); await ended();
  const s2 = await since(n0, 600);
  R.check(r.over && s1.join() === 'started-solo-classic' && s2.join() === 'started-solo-classic,finished-solo-classic',
    `a solo Classic battle to the end: ${s1.length} request at the start, ${s2.length} in all (${s2.join(', ')})`);
  n0 = sent.length;
  await page.click('#rematchBtn');
  await page.waitForFunction(() => started && !deploying && !over, null, { timeout: 15000 });
  await page.evaluate(() => backToMenu());
  const s3 = await since(n0, 1800);
  R.check(s3.join() === 'started-solo-classic', `a rematch left early for the menu: started only (${s3.join(', ')})`);
  // every mode of the new modes, left early: started only, under its mode
  for (const k of ['team', 'bots', 'ffa']) {
    n0 = sent.length;
    await toBattle(page, k);
    await page.evaluate(() => backToMenu());
    const s = await since(n0, 1800);
    R.check(s.join() === 'started-solo-' + k, `a solo ${k} battle left early: started only (${s.join(', ') || 'none'})`);
  }
  // the lesson and a challenge, conceded (a concession ends the battle: its end screen counts it as finished)
  for (const [k, go] of [['lesson', () => toBattle(page, 'lesson')], ['challenge', () => page.evaluate(() => startChallenge('water'))]]) {
    n0 = sent.length;
    await go();
    await page.waitForFunction(() => started && !deploying, null, { timeout: 15000 });
    await page.evaluate(() => { countdown = 0; concede(); concede(); });
    await ended();
    const s = await since(n0, 600);
    R.check(s.join() === `started-solo-${k},finished-solo-${k}`, `the ${k} conceded: started and finished (${s.join(', ')})`);
    await page.evaluate(() => backToMenu());
  }
  // a friend's page (and so a watcher's, which is one too) never counts, even to its end screen
  n0 = sent.length;
  await page.evaluate(() => {
    startBattle('guest', { mac: defaultSpec('mac'), per: defaultSpec('per') }, 'per');
    setTimeout(() => { over = true; showEnd(false, 'Connection lost', 'The host left the game'); }, 50);
  });
  const sg = await since(n0, 800);
  await page.evaluate(() => backToMenu());
  R.check(!sg.length, `a friend's page sends nothing (${sg.length} requests)`);
  const bodies = sent.filter(s => s[0] !== 'POST' || s[2]);
  const told = site.battles().slice(b0);
  R.check(!bodies.length && told.length === sent.length && !errors.length,
    `every count a bodyless POST, all ${told.length} answered by the site; no errors${errors.length ? ': ' + errors[0] : ''}`);
  out.battles.sent = sent.map(s => s[1]);
  await context.close();
  // offline: nothing is sent and nothing kept for later; /b failing changes nothing
  {
    const c2 = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const got = [];
    c2.on('request', r => { if (new URL(r.url()).pathname === '/b') got.push(r.url()); });
    const { page: p2, errors: e2 } = await newGamePage(c2, site.url);
    await p2.waitForTimeout(300);
    await c2.setOffline(true);
    await toBattle(p2, 'classic');
    const r2 = await finishBattle(p2);
    await p2.waitForFunction(() => !document.getElementById('end').classList.contains('hidden'), null, { timeout: 15000 });
    await p2.waitForTimeout(500);
    const off = got.length;
    await c2.setOffline(false);
    await p2.waitForTimeout(1000);
    // (offline, the page's other fetches, such as a font not yet used, fail as they would without the counts)
    const bad = e2.filter(e => /\/b\?/.test(e) || /^page error/.test(e));
    R.check(r2.over && off === 0 && got.length === 0 && !bad.length, `offline: a battle to the end sends nothing, and nothing follows once back online (${off}, then ${got.length}); no page error and no failed /b${bad.length ? ': ' + bad[0] : ''}`);
    // started offline, back online before the end: no start was sent, so no finish either
    await p2.evaluate(() => backToMenu());
    got.length = 0;
    await c2.setOffline(true);
    await toBattle(p2, 'classic');
    await p2.waitForTimeout(300);
    await c2.setOffline(false);
    await p2.waitForFunction(() => navigator.onLine, null, { timeout: 5000 });
    const r3 = await finishBattle(p2);
    await p2.waitForFunction(() => !document.getElementById('end').classList.contains('hidden'), null, { timeout: 15000 });
    await p2.waitForTimeout(500);
    R.check(r3.over && got.length === 0, `started offline and finished online: nothing sent, no finish without its start (${got.length} requests)`);
    await c2.close();
  }
  for (const how of ['abort', 'status 500']) {
    const c3 = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await c3.route(u => new URL(u).pathname === '/b', q => how === 'abort' ? q.abort('failed') : q.fulfill({ status: 500, body: '' }));
    const { page: p3, errors: e3 } = await newGamePage(c3, site.url);
    await p3.waitForTimeout(300);
    const res = await toBattle(p3, 'classic').then(() => finishBattle(p3)).then(x => x.over ? 'ok' : 'not over', e => 'failed: ' + e.message);
    await p3.waitForFunction(() => !document.getElementById('end').classList.contains('hidden'), null, { timeout: 15000 }).catch(() => {});
    await p3.waitForTimeout(500);
    const own = e3.filter(e => !/\/b\?/.test(e) && !/^console: Failed to load resource/.test(e));
    const hp = await pageHealth(p3);
    R.check(res === 'ok' && !own.length && hp.errors === 0 && !hp.errorBox, `/b ${how}: a battle plays to its end as before, no page error (${res}${own.length ? ', ' + own[0] : ''})`);
    await c3.close();
  }
  await browser.close();
}

// ---------- T6.3 refresh rates ----------
if (want('refresh')) {
  out.refresh = {};
  console.log('T6.3 screens of 30, 60 and 144 frames a second (Chromium; the frame timer is replaced by one at that rate)');
  const browser = await chromium.launch();
  for (const hz of [30, 60, 144]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const { page, errors } = await newGamePage(context, null, { init: `(() => {
      const iv = 1000 / ${hz}; let next = performance.now();
      window.requestAnimationFrame = cb => { next += iv; const wait = Math.max(0, next - performance.now()); return setTimeout(() => cb(performance.now()), wait); };
      window.cancelAnimationFrame = id => clearTimeout(id);
    })()` });
    await gotoGame(page, site.url);
    await toBattle(page, 'classic');
    await page.evaluate(() => { humanArmies = () => []; });
    const a = await page.evaluate(() => ({ t: time, real: performance.now() }));
    await page.waitForTimeout(6000);
    const b = await page.evaluate(() => ({ t: time, real: performance.now() }));
    const battleSpeed = (b.t - a.t) / ((b.real - a.real) / 1000);
    const fr = await measureFrames(page, 2000);
    // camera: hold D for 2 s
    await page.evaluate(() => { cam.x = WORLD.w / 2; cam.z = 1; });
    const c0 = await page.evaluate(() => ({ x: cam.x, t: performance.now() }));
    await page.keyboard.down('d'); await page.waitForTimeout(2000); await page.keyboard.up('d');
    const c1 = await page.evaluate(() => ({ x: cam.x, t: performance.now() }));
    const camSpeed = (c1.x - c0.x) / ((c1.t - c0.t) / 1000);
    out.refresh[hz] = { battleSpeed, camSpeed, fps: fr.fps, errors: errors.length };
    R.info(`${hz} a second: ${fr.fps} frames/s measured, battle runs at ${battleSpeed.toFixed(3)} of real time, camera ${Math.round(camSpeed)} map units/s`);
    await context.close();
  }
  await browser.close();
  const rs = Object.values(out.refresh), bs = rs.map(r => r.battleSpeed), cs = rs.map(r => r.camSpeed);
  R.check(bs.every(v => Math.abs(v - 1) < 0.05), `battle speed the same at every rate (${bs.map(v => v.toFixed(3)).join(' / ')}, target 1 within 5%)`);
  R.perf(Math.max(...cs) / Math.min(...cs) < 1.1, `camera speed the same at every rate (within 10%: ${cs.map(Math.round).join(' / ')})`);
  console.log('');
}

// ---------- T3 speed of drawing and loading (a real window) ----------
if (want('perf')) {
  out.perf = {};
  console.log(`T3 speed of drawing: 8 armies, 72 units, large field (${windowedName()} in a real window${PERF_SOFT ? '; speed targets reported only' : ''})`);
  // Windows: Edge, installed and signed (Smart App Control on the owner's computer blocks Playwright's own full Chromium,
  // its window-less one runs). Elsewhere Playwright's Chromium in a window (under xvfb on a Linux runner).
  const browser = await launchWindowed({ args: ['--window-position=0,0'] });
  R.info(`browser: ${windowedName()} ${browser.version()} on ${process.platform}`);
  const run = async (label, ctxOpts, fn) => {
    const context = await browser.newContext(ctxOpts);
    const { page, errors } = await newGamePage(context, site.url);
    await page.bringToFront();
    try { return await fn(page, context); } finally { if (errors.length) R.info(`${label}: errors: ${errors.join(' | ')}`); await context.close(); }
  };
  const line = (label, m) => R.info(`${label}: ${m.fps} frames/s, slowest 1% ${m.low1}/s, battle + drawing ${m.workAvg} ms (99%: ${m.work99}), battle ${m.updateMs} ms, drawing ${m.renderMs} ms, dots below zoom ${m.dotZoom}`);

  // T3.1 1920 x 1080, starting zoom and zoomed in on the melee
  await run('T3.1', { viewport: { width: 1920, height: 1080 } }, async page => {
    const b = await bigBattle(page);
    R.info(`${b.armies} armies, ${b.units} units, ${Math.round(b.time)} s into the battle`);
    await page.waitForTimeout(1500);
    const start = await measureFrames(page, 8000); line('T3.1 1920 x 1080, starting zoom', start);
    await zoomOnMelee(page); await page.waitForTimeout(1500);
    const close = await measureFrames(page, 8000); line('T3.1 1920 x 1080, zoomed in on the melee', close);
    out.perf.t31 = { start, close };
    R.perf(start.fps >= 55 && close.fps >= 55, `T3.1 55 frames/s or more (${start.fps}, ${close.fps})`);
    R.perf(start.low1 >= 30 && close.low1 >= 30, `T3.1 slowest 1% no slower than 30/s (${start.low1}, ${close.low1})`);
    R.perf(start.workAvg <= 8 && close.workAvg <= 8, `T3.1 battle + drawing 8 ms or less (${start.workAvg}, ${close.workAvg})`);

    // T3.5 fog of war and minimap, same battle
    const cost = async () => (await measureFrames(page, 5000)).workAvg;
    await page.evaluate(() => { cam.z = 0.6; clampCam(); });
    await page.waitForTimeout(800);
    const base = await cost();
    await page.evaluate(() => { rules.x |= 2; updateFog(); }); await page.waitForTimeout(800);
    const fog = await cost();
    await page.evaluate(() => { rules.x &= ~2; updateFog(); if (showMini) toggleMini(); }); await page.waitForTimeout(800);
    const noMini = await cost();
    await page.evaluate(() => { if (!showMini) toggleMini(); });
    out.perf.t35 = { base, fog, noMini };
    R.info(`T3.5 battle + drawing: fog off, minimap on ${base} ms; fog on ${fog} ms; minimap off ${noMini} ms`);
    R.perf(fog - base <= 2 && base - noMini <= 2, `T3.5 fog costs ${(fog - base).toFixed(1)} ms, minimap ${(base - noMini).toFixed(1)} ms (2 ms or less each)`);

    // T3.2 processor slowed 4 and 6 times
    // The game's rule (frame() in the game): renderAvg = renderAvg * 0.9 + this frame's drawing * 0.1; once it has stayed
    // over 16 ms for more than 1.5 s of frame time without a break (slowT, each frame counting at most 0.05 s), dots are
    // used from a zoom 0.4 higher (dotZoom, up to 2.4), and the count and the average start again from 0. The test does
    // not trust the game's own numbers: it records each frame's drawing time and interval as the game hands them to
    // statFrame() (wrapped from here, never in the game file), replays the rule by itself, and requires a switch on the
    // very frame the rule calls for one and none at other times (issue 47). A plain mean over 16 ms is not the rule: a
    // few long stalls on a loaded machine raise the mean while most frames draw quickly, and dots would not help there.
    const dotsWatch = () => page.evaluate(() => {
      const rec = { avg0: renderAvg, slow0: slowT, dz0: dotZoom, f: [] }, orig = statFrame;
      window.__dots = rec;
      statFrame = function (now, gap, upMs, reMs) { rec.f.push([gap, reMs, dotZoom]); return orig.apply(this, arguments); };
      rec.stop = () => { statFrame = orig; return { avg0: rec.avg0, slow0: rec.slow0, dz0: rec.dz0, f: rec.f, dz: dotZoom }; };
    });
    const dotsCheck = async () => {
      const d = await page.evaluate(() => window.__dots.stop());
      // replay: the frame after a due switch must show dotZoom 0.4 higher, every other frame the same as before
      let avg = d.avg0, slow = d.slow0, dz = d.dz0, due = 0, wrong = 0, longest = 0, firstWrong = '';
      const f = d.f.concat([[0, 0, d.dz]]);   // the dots after the last recorded frame
      for (let i = 0; i < f.length; i++) {
        if (Math.abs(f[i][2] - dz) > 1e-9 && !wrong++) firstWrong = `frame ${i}: dots below ${f[i][2]}, the rule says ${Math.round(dz * 10) / 10}`;
        dz = f[i][2];   // follow the game from here, so one miss is counted once
        if (i === f.length - 1) break;
        const [gap, re] = f[i];
        avg = avg * 0.9 + re * 0.1;
        slow = avg > 16 ? slow + Math.min(0.05, gap / 1000) : 0;
        longest = Math.max(longest, slow);
        if (slow > 1.5 && dz < 2.4) { due++; dz += 0.4; slow = 0; avg = 0; }
      }
      const r1 = v => Math.round(v * 10) / 10;
      return { frames: d.f.length, due, wrong, firstWrong, longest: Math.round(longest * 100) / 100, dz0: r1(d.dz0), dz: r1(d.dz) };
    };
    const dotsLine = (label, c) => R.check(c.wrong === 0, c.wrong
      ? `${label}: soldiers did not switch to dots when the game's rule called for it (${c.due} switch(es) due over ${c.frames} frames, ${c.wrong} frame(s) wrong; first: ${c.firstWrong})`
      : `${label}: switch to dots follows the game's rule (${c.frames} frames, drawing over 16 ms on its running average for up to ${c.longest} s; ${c.due} switch(es) due and made, dots below ${c.dz0} -> ${c.dz})`);

    const cdp = await page.context().newCDPSession(page);
    for (const rate of [4, 6]) {
      await page.evaluate(() => { dotZoom = 0.8; cam.z = 1.2; clampCam(); });
      await dotsWatch();
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      await page.waitForTimeout(4000);
      const a = await page.evaluate(() => ({ t: time, real: performance.now() }));
      const m = await measureFrames(page, 6000);
      const b2 = await page.evaluate(() => ({ t: time, real: performance.now() }));
      const c = await dotsCheck();
      const speedOfBattle = (b2.t - a.t) / ((b2.real - a.real) / 1000);
      out.perf['t32x' + rate] = { ...m, speedOfBattle, dots: c };
      line(`T3.2 processor ${rate} times slower`, m);
      R.info(`T3.2 ${rate} times slower: the battle runs at ${speedOfBattle.toFixed(2)} of real time (solo; the host fix for online play is step 3.2)`);
      if (rate === 4) R.perf(m.fps >= 30, `T3.2 4 times slower: 30 frames/s or more (${m.fps})`);
      dotsLine(`T3.2 ${rate} times slower`, c);
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

    // T3.2 drawing made slow on purpose, so the switch is tested on every computer, not only where drawing happens to
    // be slow: from here render() is wrapped to wait 20 ms more each frame (the game file is not touched). The running
    // average then passes 16 ms within about ten frames, and the soldiers must switch to dots within 3 s.
    await page.evaluate(() => { dotZoom = 0.8; cam.z = 1.2; clampCam(); });
    await dotsWatch();
    await page.evaluate(() => {
      const orig = render;
      window.__slowDraw = orig;
      render = function () { const t = performance.now() + 20; while (performance.now() < t) { /* drawing made slow */ } return orig.apply(this, arguments); };
    });
    await page.waitForTimeout(3000);
    await page.evaluate(() => { render = window.__slowDraw; });
    const forced = await dotsCheck();
    out.perf.t32forced = forced;
    dotsLine('T3.2 drawing slowed by 20 ms a frame', forced);
    R.check(forced.dz > forced.dz0, `T3.2 drawing slowed by 20 ms a frame: soldiers switched to dots within 3 s (dots below ${forced.dz0} -> ${forced.dz})`);
    await page.evaluate(() => { dotZoom = 0.8; });
  });

  // T3.3 high-density screen
  await run('T3.3', { viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 2 }, async page => {
    await bigBattle(page); await page.waitForTimeout(1500);
    const m = await measureFrames(page, 8000); line('T3.3 2560 x 1440 at pixel ratio 2', m);
    out.perf.t33 = m;
    R.perf(m.fps >= 45, `T3.3 45 frames/s or more (${m.fps})`);
  });

  // T3.4 smaller windows: speed, and no panels on top of each other
  for (const [w, h] of [[1366, 768], [1024, 768]]) {
    await run('T3.4', { viewport: { width: w, height: h } }, async page => {
      await bigBattle(page);
      await page.evaluate(() => { selected.clear(); selected.add(regs.find(r => r.alive && mine(r))); updateHud(); });
      await page.waitForTimeout(1500);
      const m = await measureFrames(page, 6000); line(`T3.4 ${w} x ${h}`, m);
      const overlaps = await page.evaluate(() => {
        // the top bar is a full-width strip: compare what is drawn in it (each army's bar and the clock), not the strip
        const els = [...document.querySelectorAll('#hud > *')].map((e, i) => ['hud' + (i + 1), e])
          .concat(['panel', 'orders', 'help', 'helpBtn', 'mini', 'concedeBtn', 'toasts'].map(id => [id, document.getElementById(id)]));
        const boxes = els.filter(([, e]) => e && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && !e.classList.contains('hidden') && e.getBoundingClientRect().width > 0)
          .map(([id, e]) => [id, e.getBoundingClientRect()]);
        const hit = [];
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
          const [a, A] = boxes[i], [b, B] = boxes[j];
          if (A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1) hit.push(a + '/' + b);
        }
        return { shown: boxes.map(b => b[0]), hit };
      });
      out.perf['t34_' + w] = { ...m, overlaps };
      R.perf(m.fps >= 55, `T3.4 ${w} x ${h}: 55 frames/s or more (${m.fps})`);
      R.check(!overlaps.hit.length, `T3.4 ${w} x ${h}: no panels overlap (${overlaps.shown.join(', ')})${overlaps.hit.length ? ': ' + overlaps.hit.join(', ') : ''}`);
    });
  }

  // T3.6 loading on a fast line and on 1.6 Mbit/s
  for (const [label, cond] of [['fast line', null], ['1.6 Mbit/s line', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 0.75e6 / 8 }]]) {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    if (cond) await cdp.send('Network.emulateNetworkConditions', cond);
    let bytes = 0; cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; });
    const s = Date.now();
    await page.goto(site.url);
    await page.waitForFunction(() => window.__stats && document.querySelector('#modeSeg button') && !document.getElementById('startBtn').disabled);
    const usable = Date.now() - s;
    await page.waitForTimeout(500);
    const menuBytes = bytes;
    await page.evaluate(async () => { await document.fonts.load('600 20px Cinzel'); await document.fonts.load('400 14px Inter'); });
    await page.waitForTimeout(300);
    out.perf['t36_' + (cond ? 'slow' : 'fast')] = { usable, menuBytes, withFonts: bytes };
    const limit = cond ? 5000 : 2000;
    R.perf(usable <= limit, `T3.6 ${label}: menu usable after ${usable} ms (target ${limit / 1000} s); ${Math.round(menuBytes / 1024)} KB for the menu, ${Math.round(bytes / 1024)} KB with both fonts`);
    if (!cond) R.check(bytes <= 165 * 1024, `T3.6 165 KB or less sent, fonts included (${Math.round(bytes / 1024)} KB)`);
    await context.close();
  }
  await browser.close();
  console.log('');
}

await site.close();
out.fails = R.fails; out.speedMisses = R.soft; out.platform = process.platform; out.seconds = Math.round((Date.now() - t0) / 1000);
writeOut('e2e.json', out);
const soft = R.soft.length ? `; ${R.soft.length} speed target(s) missed, reported only` : '';
console.log(R.fails.length ? `e2e: ${R.fails.length} check(s) failed${soft} (${out.seconds} s)` : `e2e: all passed${soft} (${out.seconds} s)`);
process.exit(R.fails.length ? 1 : 0);
