// Screenshots of the game for the /about page and the press kit (issue 131), taken from the game itself.
//   node tests/screenshots.mjs [--port=8814]
// Builds the site, serves dist/ on 127.0.0.1, plays the game in window-less Chromium at 1920 x 1080 and writes:
//   static/press/<name>.jpg   1920 x 1080 (JPEG, quality 88), for stores, portals and anyone writing about the game
//   static/shots/<name>.jpg   960 x 540 (JPEG, quality 80), shown on the /about page
//   static/press/crown.svg and crown-1024.png   the crown emblem (static/favicon.svg), as it is and drawn at 1024 pixels
// Six pictures: the main menu, the muster, a battle, all against all, Woods and the end report. Only this game's own
// picture: everything is drawn by the game's page. Math.random is seeded (mulberry32), so the same game file gives the
// same battles and the same pictures, though not byte for byte: pixels differ slightly between browser builds, and the
// battle pictures by a frame or two, as the browser times the first real frames after Begin.
// Run `npm run build` again afterwards (or any test that builds), so dist/ carries the new pictures.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';
import { build } from '../build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.join(here, '..');
const PRESS = path.join(SITE, 'static', 'press'), SMALL = path.join(SITE, 'static', 'shots');
const port = Number((process.argv.find(a => a.startsWith('--port=')) || '=8814').split('=')[1]);
export const SHOTS = ['menu', 'muster', 'battle', 'all-against-all', 'woods', 'report'];

const SEED = `(() => {
  let a = 131;
  Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
})()`;

build();
const server = await startServer(port, path.join(SITE, 'dist'));
const url = `http://localhost:${port}/`;
const browser = await chromium.launch();
const errors = [];
fs.mkdirSync(PRESS, { recursive: true });
fs.mkdirSync(SMALL, { recursive: true });

// A fresh page on the menu (a new context each time: no remembered menu choices).
async function menu() {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(SEED);
  // the battle is held still for its picture (so the picture is the same every run) without the pause's words, the
  // opening banner or quick-message toasts on it (the banner ran into the army list of all against all)
  await page.addInitScript(() => { window.hold = () => { paused = true; pauseText = () => ''; for (const id of ['banner', 'toasts']) document.getElementById(id).style.visibility = 'hidden'; document.getElementById('speed').style.visibility = 'hidden'; }; });
  await page.goto(url);
  await page.waitForFunction(() => window.__stats && document.querySelector('#modeSeg button'));
  await page.mouse.move(1919, 1079);
  return page;
}
// From the menu, with mode and battlefield chosen, through muster and deploy into the battle; the computer then
// commands every army for `ahead` seconds of battle time and the battle is paused there.
async function battle(page, kind, map, ahead) {
  await page.click(`#modeSeg button[data-kind="${kind}"]`);
  if (map) await page.click(`#mapSeg button[data-map="${map}"]`);
  await page.click('#startBtn');
  await page.click('#nextBtn');
  await page.click('#readyBtn');
  await page.waitForFunction(() => started && !deploying);
  return page.evaluate(ahead => {
    countdown = 0; humanArmies = () => [];
    while (time < ahead && !over) update(1 / 30);
    hold();
    return { time, over };
  }, ahead);
}
// Looks at the thickest fighting at zoom z (view space, so a turned view is handled by toScreen's own turn).
const lookAtMelee = (page, z) => page.evaluate(z => {
  let best = null, bn = -1;
  for (const r of regs) if (r.alive && !r.wait && r.engaged.length > bn) { bn = r.engaged.length; best = r; }
  if (best) { const [vx, vy] = w2v(best.x, best.y); cam.x = vx; cam.y = vy; }
  cam.z = z; clampCam();
}, z);

// One picture: the page as it is drawn now, at 1920 x 1080 and 960 x 540.
async function shoot(page, name) {
  await page.waitForTimeout(700);
  const png = await page.screenshot({ type: 'png' });
  const helper = await browser.newPage();
  const out = await helper.evaluate(async b64 => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const jpg = (w, h, q) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h); return c.toDataURL('image/jpeg', q).split(',')[1]; };
    return { w: img.width, h: img.height, big: jpg(1920, 1080, 0.88), small: jpg(960, 540, 0.8) };
  }, png.toString('base64'));
  await helper.close();
  if (out.w !== 1920 || out.h !== 1080) throw new Error(`${name}: the page was drawn at ${out.w} x ${out.h}`);
  fs.writeFileSync(path.join(PRESS, name + '.jpg'), Buffer.from(out.big, 'base64'));
  fs.writeFileSync(path.join(SMALL, name + '.jpg'), Buffer.from(out.small, 'base64'));
  console.log(`${name}: ${Math.round(Buffer.from(out.big, 'base64').length / 1024)} KB at 1920 x 1080, ${Math.round(Buffer.from(out.small, 'base64').length / 1024)} KB at 960 x 540`);
}

try {
  // 1. the main menu, all against all of six chosen, so the lineup and the field's preview show
  let page = await menu();
  await page.click('#modeSeg button[data-kind="ffa"]');
  await shoot(page, 'menu');
  await page.context().close();

  // 2. the muster (Classic, the Macedonians)
  page = await menu();
  await page.click('#startBtn');
  await page.waitForSelector('#setup:not(.hidden)');
  await shoot(page, 'muster');

  // 3. a battle: Classic on the Plain of Gaugamela, 40 s in, close on the fighting
  await page.click('#nextBtn');
  await page.click('#readyBtn');
  await page.waitForFunction(() => started && !deploying);
  await page.evaluate(() => { countdown = 0; humanArmies = () => []; while (time < 40 && !over) update(1 / 30); hold(); });
  await lookAtMelee(page, 1.5);
  await shoot(page, 'battle');

  // 6. the end report of that battle, fought to its end by the computer
  await page.evaluate(() => {
    paused = false; for (const id of ['speed', 'banner', 'toasts']) document.getElementById(id).style.visibility = '';
    const t0 = performance.now();
    while (!over && time < 1500 && performance.now() - t0 < 20000) update(1 / 30);
  });
  await page.waitForSelector('#end:not(.hidden)', { timeout: 20000 });
  await page.waitForTimeout(1500);
  await shoot(page, 'report');
  await page.context().close();

  // 4. all against all on Crossroads, 75 s in, the whole field
  page = await menu();
  await battle(page, 'ffa', 'crossroads', 75);
  await page.evaluate(() => { const [vx, vy] = w2v(WORLD.w / 2, WORLD.h / 2); cam.x = vx; cam.y = vy; cam.z = Math.min(W / WORLD.w, H / WORLD.h) * 1.35; clampCam(); });
  await shoot(page, 'all-against-all');
  await page.context().close();

  // 5. a team battle in the Woods, 50 s in, looking at the west wood
  page = await menu();
  await battle(page, 'team', 'woods', 50);
  await page.evaluate(() => {
    const w = MAP.woods[0], [vx, vy] = w2v(w.x, w.y);
    let best = null, bd = 1e9;
    for (const r of regs) if (r.alive && !r.wait && r.engaged.length) { const d = Math.hypot(r.x - w.x, r.y - w.y); if (d < bd) { bd = d; best = r; } }
    const [, by] = best ? w2v(best.x, best.y) : [vx, vy];
    cam.z = 1.1; cam.x = Math.max(vx, W / 2 / cam.z + 20); cam.y = (vy + by) / 2; clampCam();
  });
  await shoot(page, 'woods');
  await page.context().close();

  // the crown emblem
  fs.copyFileSync(path.join(SITE, 'static', 'favicon.svg'), path.join(PRESS, 'crown.svg'));
  const icon = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  await icon.setContent(`<style>html,body{margin:0;background:transparent}</style><img src="data:image/svg+xml;base64,${fs.readFileSync(path.join(SITE, 'static', 'favicon.svg')).toString('base64')}" width="1024" height="1024">`);
  await icon.waitForTimeout(200);
  fs.writeFileSync(path.join(PRESS, 'crown-1024.png'), await icon.screenshot({ type: 'png', omitBackground: true }));
  console.log('crown: crown.svg and crown-1024.png');
} finally {
  await browser.close();
  server.close();
}
if (errors.length) { console.log('errors on the page:\n  ' + errors.join('\n  ')); process.exit(1); }
console.log(`pictures written to static/press/ and static/shots/ (run npm run build to put them in dist/)`);
