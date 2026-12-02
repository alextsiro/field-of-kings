// npm run test:soak: long play (group T7). Phase 1 has the solo part only:
//   T7.2 one solo battle left on the end screen for 30 minutes: memory steady, processor use low.
// (T7.1 ten online rematches and T7.3 an online lobby left open come with online play in Phase 2.)
//   node tests/soak.mjs [minutes]     default 30
// Chromium without a window; memory and processor time from the browser's own counters, a sample a minute.
import { chromium } from 'playwright';
import { startSite, newGamePage, toBattle, finishBattle, pageHealth, writeOut, reporter } from './e2e/lib.mjs';

const minutes = Number(process.argv[2]) || 30;
const R = reporter();
const site = await startSite(8791);
console.log(`T7.2 a solo battle left on the end screen for ${minutes} minutes (built page ${site.version})`);
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const { page, errors } = await newGamePage(context, site.url);
await toBattle(page, 'classic');
const fin = await finishBattle(page);
await page.waitForSelector('#end:not(.hidden)', { timeout: 20000 });
console.log(`  battle over after ${Math.round(fin.time)} s; sampling every minute`);
const cdp = await context.newCDPSession(page);
await cdp.send('Performance.enable');
const metrics = async () => {
  await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  return { heap: m.JSHeapUsedSize, nodes: m.Nodes, listeners: m.JSEventListeners, task: m.TaskDuration, t: m.Timestamp };
};
const samples = [];
let prev = await metrics();
await page.waitForTimeout(60000);   // the first minute settles; measured from here
prev = await metrics();
for (let i = 1; i <= minutes; i++) {
  await page.waitForTimeout(60000);
  const m = await metrics();
  const cpu = (m.task - prev.task) / (m.t - prev.t);   // share of one processor core used by the page
  samples.push({ minute: i, heapMB: +(m.heap / 1048576).toFixed(2), nodes: m.nodes, listeners: m.listeners, cpu: +(cpu * 100).toFixed(1) });
  console.log(`  minute ${String(i).padStart(2)}: memory ${(m.heap / 1048576).toFixed(1)} MB, ${m.nodes} page nodes, processor ${(cpu * 100).toFixed(1)}% of one core`);
  prev = m;
}
const h = await pageHealth(page);
await browser.close(); await site.close();
const first = samples[0], lastS = samples[samples.length - 1];
const growth = (lastS.heapMB - first.heapMB) / first.heapMB;
const cpuAvg = samples.reduce((s, x) => s + x.cpu, 0) / samples.length;
R.check(growth < 0.1, `memory steady: ${first.heapMB} MB after the first minute, ${lastS.heapMB} MB at the end (${(growth * 100).toFixed(1)}%, target under 10%)`);
R.check(lastS.nodes <= first.nodes * 1.1, `page nodes steady: ${first.nodes} to ${lastS.nodes}`);
R.check(cpuAvg < 15, `processor use low: ${cpuAvg.toFixed(1)}% of one core on average (target under 15%)`);
R.check(!errors.length && !h.errors, 'no script errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
writeOut('soak.json', { date: new Date().toISOString(), version: site.version, minutes, samples, growth, cpuAvg, fails: R.fails });
console.log(R.fails.length ? `soak: ${R.fails.length} check(s) failed` : 'soak: all passed');
process.exit(R.fails.length ? 1 : 0);
