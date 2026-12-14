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
//   refresh  T6.3: screens of 30, 60 and 144 frames a second: same battle speed and camera speed; Chromium
//   perf     T3.1 to T3.6: speed of drawing and of loading; a real window (opens windows on the screen): Edge on Windows,
//            Playwright's Chromium elsewhere (Linux without a screen: xvfb-run -a node tests/e2e.mjs perf)
// PERF_REPORT_ONLY=1 (CI on Linux, never on Windows): the speed targets of T3.1 to T3.5, T3.6's load times and T6.3's
// camera speed (frames from a timer on a loaded runner arrive late and unevenly) are reported without failing the run;
// T6.3's battle speed, T3.2's switch to dots, T3.4's panel overlaps and T3.6's bytes still count.
// Numbers go to tests/out/e2e.json; the ones that count are copied into tests/RESULTS.md by hand.
import { startSite, newGamePage, gotoGame, pageHealth, toBattle, finishBattle, measureFrames, bigBattle, zoomOnMelee,
  BROWSERS, writeOut, reporter, launchWindowed, windowedName, PERF_SOFT } from './e2e/lib.mjs';
import { chromium } from 'playwright';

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
    if (!cond) R.check(bytes <= 150 * 1024, `T3.6 150 KB or less sent, fonts included (${Math.round(bytes / 1024)} KB)`);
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
