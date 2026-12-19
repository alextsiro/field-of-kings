// Tests for the site build (issue 8). Quick: a few seconds. Never touches the real game file or site/dist/.
//   node tests/unit-build.mjs
// - refusals: altered copies of the game file, written to a temporary folder, are fed to build(); each forbidden tag
//   (doctype, <html>, <head>, <body>), a second <script> and each test word must stop the build, and nothing is written;
// - the content policy in _headers carries the sha256 of every inline script, taken after turning CRLF into LF;
// - window.__BUILD = package version + "+" + short commit, with "-changed" when the game or the wrapper differ from the
//   commit (checked in a throwaway git repository holding a copy of the build), the package version alone without git;
// - the normal build has nothing between the /*TT3*/ markers; the --test build keeps the block byte for byte.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build, TT3, aboutPage } from '../build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.join(here, '..'), ROOT = path.join(SITE, '..');
const GAME = path.join(ROOT, 'gaugamela-poc', 'index.html');
let failed = 0, passed = 0;
const ok = (cond, what) => { console.log((cond ? 'pass  ' : 'FAIL  ') + what); if (cond) passed++; else failed++; };

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fok-unit-build-'));
const gameBefore = fs.readFileSync(GAME);
const src = gameBefore.toString('utf8');
const tmpFile = (name, text) => { const f = path.join(TMP, name); fs.writeFileSync(f, text); return f; };
const hashLF = s => crypto.createHash('sha256').update(s.replace(/\r\n/g, '\n').replace(/\r/g, '\n'), 'utf8').digest('base64');
const scriptsOf = html => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const git = (cwd, ...a) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'user.name=t', '-c', 'user.email=t@t', ...a],
  { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

try {
  // ---------- 1. refusals ----------
  // Each altered copy must make build() throw "build failed: ..." before anything is written.
  const refuses = (bad, what, why) => {
    const dist = path.join(TMP, 'dist-refused');
    let msg = '';
    try { build({ src: tmpFile('bad.html', bad), dist }); } catch (e) { msg = e.message; }
    ok(msg.startsWith('build failed: ') && why.test(msg) && !fs.existsSync(dist), `refuses ${what}` + (msg ? ` ("${msg.slice(14, 80)}")` : ': it built'));
  };
  const TAG = /doctype, <html>, <head> or <body>/;
  refuses('<!doctype html>\r\n' + src, 'a doctype', TAG);
  refuses('<!DOCTYPE html>\r\n' + src, 'a doctype in capitals', TAG);
  refuses('<html lang="en">\r\n' + src, 'an <html> tag', TAG);
  refuses('<html>\r\n' + src, 'a bare <html> tag', TAG);
  refuses(src.replace('<style>', '<head>\r\n<style>'), 'a <head> tag', TAG);
  refuses(src.replace('<style>', '<HEAD><style>'), 'a <HEAD> tag in capitals', TAG);
  refuses(src.replace('<script>', '<body>\r\n<script>'), 'a <body> tag', TAG);
  refuses(src.replace('<script>', '<body class="x"><script>'), 'a <body> tag with attributes', TAG);
  refuses(src + '<script>window.x = 1</script>', 'a second <script> at the end', /2 <script> blocks; expected 1/);
  refuses(src.replace('<script>', '<script src="a.js"></script>\r\n<script>'), 'a second <script src> before the game', /2 <script> blocks/);
  refuses(src.replace('<script>', '<SCRIPT type="module"></SCRIPT>\r\n<script>'), 'a second <SCRIPT> in capitals', /2 <script> blocks/);
  for (const word of ['mock', 'srcdoc', 'harness', '__test', '_mp-test', 'Mock', 'HARNESS'])
    refuses(src.replace('// ---------- loop', `// ${word}\r\n// ---------- loop`), `the test word "${word}"`, new RegExp(`test code \\(${word}\\)`));
  refuses(src.replace('<script>', '<div srcdoc="x"></div>\r\n<script>'), 'a test word in the page HTML', /test code \(srcdoc\)/);
  // the other shapes splitSource refuses
  refuses(src.replace('</style>', '</stile>'), 'a file without </style>', /no <\/style>/);
  refuses('<meta name="robots" content="none">\r\n' + src, 'an unexpected tag before the style', /unexpected tags before <style>/);
  refuses(src.replace(/<title>[^<]*<\/title>/, ''), 'a file without a <title>', /needs a <title> and a description/);
  refuses(src.replace(/<meta name="description" content="[^"]*">/, ''), 'a file without a description', /needs a <title> and a description/);
  {
    const i = src.indexOf('<script>'), j = src.indexOf('<style>');
    const moved = src.slice(i) + src.slice(0, i);   // the script before the style
    ok(j < i && (() => { try { build({ src: tmpFile('moved.html', moved), dist: path.join(TMP, 'dist-moved') }); return false; } catch (e) { return /build failed/.test(e.message); } })(),
      'refuses a script placed before the style');
  }
  // and accepts the game file copied as it is into the temporary folder
  {
    const dist = path.join(TMP, 'dist-copy');
    let r = null;
    try { r = build({ src: tmpFile('copy.html', src), dist }); } catch (e) { console.log('  ' + e.message); }
    ok(r && fs.existsSync(path.join(dist, 'index.html')) && fs.existsSync(path.join(dist, '_headers')), 'accepts an unaltered copy of the game file from the temporary folder');
  }

  // ---------- 2. normal build into a temporary folder ----------
  const distN = path.join(TMP, 'dist-normal'), distT = path.join(TMP, 'dist-test');
  const rN = build({ dist: distN }), rT = build({ test: true, dist: distT });
  const htmlN = fs.readFileSync(path.join(distN, 'index.html'), 'utf8'), htmlT = fs.readFileSync(path.join(distT, 'index.html'), 'utf8');
  const headersN = fs.readFileSync(path.join(distN, '_headers'), 'utf8'), headersT = fs.readFileSync(path.join(distT, '_headers'), 'utf8');
  ok(!rN.test && rT.test, 'build() reports which kind of build it made');
  for (const f of ['favicon.svg', 'preview.jpg', 'fonts/fonts.css'])
    ok(fs.readFileSync(path.join(distN, f)).equals(fs.readFileSync(path.join(SITE, 'static', f))), `static/${f} copied to the output unchanged`);

  // ---------- 3. content policy hashes ----------
  for (const [name, html, headers] of [['normal', htmlN, headersN], ['--test', htmlT, headersT]]) {
    const scripts = scriptsOf(html);
    const csp = (headers.match(/^ {2}Content-Security-Policy: (.*)$/m) || [])[1] || '';
    const allowed = [...((csp.match(/script-src ([^;]*)/) || [])[1] || '').matchAll(/'sha256-([A-Za-z0-9+/=]+)'/g)].map(m => m[1]);
    ok(scripts.length === 4, `${name}: four inline scripts (wrapper head, wrapper page, room stand-in, game): ${scripts.length}`);
    ok(allowed.length === scripts.length && scripts.every((s, k) => allowed[k] === hashLF(s)),
      `${name}: script-src lists the LF sha256 of each inline script, in page order (${allowed.length} hashes)`);
    ok((csp.match(/script-src ([^;]*)/) || [])[1].split(' ').every(t => /^'sha256-[A-Za-z0-9+/=]{44}'$/.test(t)), `${name}: script-src holds hashes and nothing else`);
  }
  {
    // The game's script has CRLF line endings: its hash must be taken after CRLF -> LF, not on the raw bytes.
    const game = scriptsOf(htmlN)[3];
    const raw = crypto.createHash('sha256').update(game, 'utf8').digest('base64');
    ok(game.includes('\r\n') && headersN.includes(`'sha256-${hashLF(game)}'`) && !headersN.includes(`'sha256-${raw}'`),
      "the game script (CRLF) is allowed by its LF hash, not by the hash of its raw bytes");
    // The same game file with LF endings gives the same policy: the browser sees the same script either way.
    const distLF = path.join(TMP, 'dist-lf');
    build({ src: tmpFile('lf.html', src.replace(/\r\n/g, '\n')), dist: distLF });
    const cspOf = h => (h.match(/script-src ([^;]*)/) || [])[1];
    ok(cspOf(fs.readFileSync(path.join(distLF, '_headers'), 'utf8')) === cspOf(headersN), 'a copy with LF endings gives the same script hashes');
  }
  ok(/^\/\*\n {2}Content-Security-Policy: .*\n {2}X-Frame-Options: DENY\n {2}X-Content-Type-Options: nosniff\n {2}Referrer-Policy: no-referrer\n\/sw\.js\n {2}Cache-Control: no-cache\n$/.test(headersN),
    '_headers: one rule for every path with the policy and three more headers, and /sw.js always checked with the site');

  // ---------- 4. TT3: the stand-in's bad-connection settings ----------
  const shim = fs.readFileSync(path.join(SITE, 'room-shim.js'), 'utf8');
  const blocks = shim.match(TT3) || [];
  ok(blocks.length >= 1 && blocks.every(b => b.length > 30), `room-shim.js has ${blocks.length} /*TT3*/ block(s) to cut`);
  const shimN = scriptsOf(htmlN)[2], shimT = scriptsOf(htmlT)[2];
  ok(!/\/\*\/?TT3\*\//.test(htmlN) && blocks.every(b => !htmlN.includes(b.replace(/\/\*\/?TT3\*\/\n?/g, '').trim())),
    'normal build: no /*TT3*/ marker and none of the text between them');
  ok(shimN === '\n' + shim.replace(TT3, ''), 'normal build: the stand-in is room-shim.js minus the TT3 blocks, nothing else changed');
  ok(shimT === '\n' + shim && blocks.every(b => htmlT.includes(b)), '--test build: the stand-in keeps every TT3 block byte for byte');
  ok(htmlT.replace(shimT, '') === htmlN.replace(shimN, ''), '--test build differs from the normal one only in the stand-in');

  // ---------- 5. window.__BUILD ----------
  const pkgVersion = JSON.parse(fs.readFileSync(path.join(SITE, 'package.json'), 'utf8')).version;
  const buildOf = html => (html.match(/<script>\nwindow\.__BUILD = ("[^"]*");\n/) || [])[1];
  {
    // this checkout: the version build() reports is the one in the page, and it names this commit
    const head = git(ROOT, 'rev-parse', '--short', 'HEAD');
    const dirty = git(ROOT, 'status', '--porcelain', '--', 'gaugamela-poc/index.html', 'site/build.mjs', 'site/wrapper', 'site/static', 'site/room-shim.js');
    const want = `${pkgVersion}+${head}${dirty ? '-changed' : ''}`;
    ok(buildOf(htmlN) === JSON.stringify(rN.version) && rN.version === want, `this checkout: window.__BUILD = ${buildOf(htmlN)} (expected "${want}")`);
  }
  {
    // A throwaway repository with a copy of the build, so the real files are never altered.
    const repo = path.join(TMP, 'repo');
    fs.mkdirSync(path.join(repo, 'gaugamela-poc'), { recursive: true });
    fs.copyFileSync(GAME, path.join(repo, 'gaugamela-poc', 'index.html'));
    fs.mkdirSync(path.join(repo, 'site'));
    for (const f of ['build.mjs', 'package.json', 'room-shim.js']) fs.copyFileSync(path.join(SITE, f), path.join(repo, 'site', f));
    for (const d of ['wrapper', 'static']) fs.cpSync(path.join(SITE, d), path.join(repo, 'site', d), { recursive: true });
    git(repo, 'init', '-q');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'copy');
    const short = git(repo, 'rev-parse', '--short', 'HEAD');
    const runBuild = () => {
      const out = execFileSync(process.execPath, [path.join(repo, 'site', 'build.mjs')], { cwd: path.join(repo, 'site'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const page = buildOf(fs.readFileSync(path.join(repo, 'site', 'dist', 'index.html'), 'utf8'));
      return { said: (out.match(/version (\S+),/) || [])[1], page: page && JSON.parse(page) };
    };
    const expect = (want, what) => { const b = runBuild(); ok(b.page === want && b.said === want, `${what}: window.__BUILD = "${b.page}" (expected "${want}")`); };
    const edit = (rel, f) => { const p = path.join(repo, rel); fs.writeFileSync(p, f(fs.readFileSync(p, 'utf8'))); };
    const reset = () => git(repo, 'checkout', '-q', '--', '.');
    expect(`${pkgVersion}+${short}`, 'clean copy');
    edit('gaugamela-poc/index.html', s => s.replace('</style>', '.x{}</style>')); expect(`${pkgVersion}+${short}-changed`, 'game file changed'); reset();
    edit('site/wrapper/head.js', s => s + '// changed\n'); expect(`${pkgVersion}+${short}-changed`, 'wrapper/head.js changed'); reset();
    edit('site/wrapper/wrapper.css', s => s + '/* changed */\n'); expect(`${pkgVersion}+${short}-changed`, 'wrapper/wrapper.css changed'); reset();
    fs.writeFileSync(path.join(repo, 'site', 'wrapper', 'new.txt'), 'new'); expect(`${pkgVersion}+${short}-changed`, 'a new file in the wrapper');
    fs.rmSync(path.join(repo, 'site', 'wrapper', 'new.txt'));
    edit('site/room-shim.js', s => s + '// changed\n'); expect(`${pkgVersion}+${short}-changed`, 'room-shim.js changed'); reset();
    fs.writeFileSync(path.join(repo, 'NOTES.txt'), 'not part of the page'); expect(`${pkgVersion}+${short}`, 'only an unrelated file changed (and dist/ written)');
    fs.rmSync(path.join(repo, '.git'), { recursive: true, force: true });
    expect(pkgVersion, 'no git repository: the package version alone');
  }

  // ---------- 6. the app: manifest, icons, service worker, content policy (issue 117) ----------
  {
    const man = JSON.parse(fs.readFileSync(path.join(distN, 'manifest.webmanifest'), 'utf8'));
    ok(man.name === 'Field of Kings' && man.start_url === '/' && man.scope === '/' && man.display === 'standalone',
      `manifest: name "${man.name}", start_url ${man.start_url}, scope ${man.scope}, display ${man.display}`);
    const pngSize = f => { const b = fs.readFileSync(path.join(distN, f)); return b.toString('hex', 0, 8) === '89504e470d0a1a0a' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null; };
    const pngs = man.icons.filter(i => i.type === 'image/png');
    ok(pngs.length === 2 && pngs.every(i => { const d = pngSize(i.src.slice(1)); return d && i.sizes === d.join('x'); }) && pngs.some(i => i.sizes === '512x512') && pngs.some(i => i.sizes === '192x192'),
      'manifest: PNG icons of 192 and 512 pixels, each file a PNG of the size it claims');
    ok(man.icons.every(i => /^\/[\w.-]+$/.test(i.src) && fs.existsSync(path.join(distN, i.src.slice(1)))), 'manifest: every icon is a file of this site');
    ok(man.icons.some(i => i.src === '/favicon.svg') && fs.readFileSync(path.join(distN, 'favicon.svg')).equals(fs.readFileSync(path.join(SITE, 'static', 'favicon.svg'))),
      "manifest: the crown emblem's own favicon.svg is one of the icons");
    ok((htmlN.match(/<link rel="manifest" href="\/manifest\.webmanifest">/g) || []).length === 1, 'the page links the manifest once');
    const csp = (headersN.match(/Content-Security-Policy: (.*)/) || [])[1] || '';
    ok(/(^|; )worker-src blob: 'self'(;|$)/.test(csp) && /(^|; )manifest-src 'self'(;|$)/.test(csp), "content policy: worker-src blob: 'self' and manifest-src 'self'");
    ok(!/https?:|\*|unsafe-eval/.test(csp.replace("style-src 'self' 'unsafe-inline'", '')), 'content policy: nothing from other sites, no eval');
    const sw = fs.readFileSync(path.join(distN, 'sw.js'), 'utf8');
    ok(sw.includes(`var V = '${rN.version}'`) && !/\{\{/.test(sw), `sw.js carries the build's version (${rN.version}) and no placeholder`);
    const keep = JSON.parse((sw.match(/var KEEP = (\[.*\]);/) || [])[1] || '[]');
    ok(keep[0] === '/' && keep.slice(1).every(f => fs.existsSync(path.join(distN, f.slice(1)))) &&
      ['/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/fonts/cinzel-latin.woff2', '/fonts/inter-latin.woff2'].every(f => keep.includes(f)),
      `sw.js keeps the page, the manifest, the icons and the fonts, all files of the build (${keep.length})`);
    ok(!/register\(/.test(scriptsOf(htmlN)[0]) && /serviceWorker\.register\('\/sw\.js'\)/.test(scriptsOf(htmlN)[1]), "the worker is registered by the wrapper's page script");
    ok(!/serviceWorker/.test(scriptsOf(htmlN)[3]), "the game's script knows nothing of the worker");

    // The worker itself, run here with a fake browser: what it answers and what it leaves to the network.
    const sandbox = () => {
      const L = {}, store = new Map(), net = { up: true, calls: [] };
      const resp = (body, ok = true) => ({ ok, type: 'basic', body, clone() { return resp(body, ok); } });
      const cache = { put: async (k, r) => { store.set(k, r.body); }, match: async k => store.has(k) ? resp(store.get(k)) : undefined, addAll: async rs => { for (const r of rs) store.set(r.url, 'kept ' + r.url); } };
      const self = { location: { origin: 'https://site.test' }, addEventListener: (t, f) => { L[t] = f; }, skipWaiting: async () => {} };
      const env = {
        self, Request: class { constructor(u, o) { this.url = u; this.cache = o && o.cache; } }, URL,
        caches: { open: async () => cache, match: async k => store.has(k) ? resp(store.get(k)) : undefined, keys: async () => ['fok-old', 'other', 'fok-' + rN.version], delete: async k => { net.deleted = (net.deleted || []).concat(k); } },
        fetch: async r => { net.calls.push(r.url); if (!net.up) throw new TypeError('offline'); return resp('fresh ' + r.url); },
        Response: { error: () => ({ error: true }) },
      };
      new Function(...Object.keys(env), sw)(...Object.values(env));
      const ask = async (url, method = 'GET', mode = 'cors') => {
        let p = null; const waits = [];
        L.fetch({ request: { url: 'https://site.test' + url, method, mode }, respondWith: x => { p = x; }, waitUntil: x => waits.push(x) });
        const r = p && await p; await Promise.all(waits); return r;
      };
      return { L, store, net, ask };
    };
    const t = sandbox();
    let w; t.L.install({ waitUntil: x => { w = x; } }); await w;
    ok(keep.every(k => t.store.get(k) === 'kept ' + k), 'install keeps every listed file');
    t.L.activate({ waitUntil: x => { w = x; } }); await w;
    ok(String(t.net.deleted) === 'fok-old', "activate removes the older builds' copies only");
    const left = [];
    for (const [u, m, mode] of [['/room/ABC234', 'GET'], ['/lobbies', 'GET'], ['/v', 'GET'], ['/stats', 'GET'], ['/stats/day', 'GET'], ['/', 'POST', 'navigate'], ['/lobbies', 'POST'], ['/preview.jpg', 'GET'], ['/other.html', 'GET', 'navigate'], ['/about', 'GET', 'navigate'], ['/about.html', 'GET', 'navigate'], ['/shots/battle.jpg', 'GET'], ['/press/press.md', 'GET'], ['/press/menu.jpg', 'GET']]) {
      const n = t.net.calls.length; const r = await t.ask(u, m, mode);
      if (r || t.net.calls.length !== n) left.push(m + ' ' + u);
    }
    ok(!left.length, 'the relay (/room/), /lobbies, /v, /stats, other requests than GET, unlisted files and the /about page with its pictures and the press kit go to the network untouched' + (left.length ? ': answered ' + left.join(', ') : ''));
    t.store.set('/', 'old page');
    let r = await t.ask('/?x=1', 'GET', 'navigate');
    ok(r && r.body === 'fresh https://site.test/?x=1' && t.store.get('/') === r.body, 'online: the page comes from the network first and the copy is renewed');
    t.net.up = false;
    r = await t.ask('/', 'GET', 'navigate');
    ok(r && r.body === 'fresh https://site.test/?x=1', 'offline: the kept page answers');
    r = await t.ask('/fonts/inter-latin.woff2');
    ok(r && r.body === 'kept /fonts/inter-latin.woff2', 'offline: the kept fonts answer');
    t.store.clear();
    r = await t.ask('/');
    ok(r && r.error, 'offline with nothing kept: a network error, not an empty page');
  }

  // ---------- 7. the page for strangers, /about, and the press kit (issue 131) ----------
  {
    const about = fs.readFileSync(path.join(distN, 'about.html'), 'utf8');
    const tpl = fs.readFileSync(path.join(SITE, 'wrapper', 'about.html'), 'utf8');
    const fontsCss = fs.readFileSync(path.join(SITE, 'static', 'fonts', 'fonts.css'), 'utf8').trim();
    ok(about.startsWith('<!doctype html>\n<html lang="en">') && /<title>Field of Kings[^<]*<\/title>/.test(about) && about.trimEnd().endsWith('</html>'),
      'about.html is built: a whole page of its own with its title');
    ok(!/<script/i.test(about) && !/\son[a-z]+=/i.test(about), 'about.html has no script and no inline event handler, so the one content policy (scripts by hash) covers it');
    ok(about.includes(fontsCss) && !/<link[^>]*fonts\.|https?:\/\/fonts\./.test(about), "about.html uses the site's own fonts (the same @font-face as the game page)");
    const addrs = [...about.matchAll(/(?:src|href|content)="([^"]*)"|url\(([^)]*)\)/g)].map(m => m[1] ?? m[2]).filter(a => /[/.]/.test(a) && !/\s/.test(a));
    const outside = about.match(/(https?:)?\/\/[a-z0-9]/gi) || [];
    ok(!outside.length && addrs.length > 10 && addrs.every(a => a.startsWith('/')), `about.html names no outside address: ${addrs.length} addresses, all on this site${outside.length ? '; found ' + outside.join(', ') : ''}`);
    const missing = addrs.filter(a => a !== '/' && !fs.existsSync(path.join(distN, a.slice(1).replace(/["']/g, ''))));
    ok(!missing.length, `every file about.html names is in the build${missing.length ? ': missing ' + missing.join(', ') : ''}`);
    ok((about.match(/<a class="play" href="\/">Play<\/a>/g) || []).length === 2, 'about.html has the Play button to / (top and bottom)');
    const range = (fontsCss.match(/unicode-range:([^;}]*)/) || [])[1].split(',').map(r => r.trim().slice(2).split('-').map(h => parseInt(h, 16)));
    const odd = [...new Set([...about.replace(/<style>[\s\S]*?<\/style>/g, '')].filter(c => c !== '\n' && !range.some(([a, b = a]) => c.codePointAt(0) >= a && c.codePointAt(0) <= b)))];
    ok(!odd.length, `about.html's text needs no character the trimmed fonts lack${odd.length ? ': ' + odd.join(' ') : ''}`);
    // issue 130: what the site counts, said the same on /about, in the press kit and in the game's About dialog
    const said = 'The site counts page visits, games hosted, friends joining and battles played, as daily totals only.';
    const pressSrc = fs.readFileSync(path.join(SITE, 'static', 'press', 'press.md'), 'utf8'), dlg = fs.readFileSync(path.join(SITE, 'wrapper', 'body.html'), 'utf8');
    ok(about.includes(said) && pressSrc.includes(said) && dlg.includes(said) && !/friends joining, as daily/.test(about + pressSrc + dlg),
      'the counting sentence (battles played too) is the same on /about, in the press kit and in the About dialog');
    ok(headersN.startsWith('/*\n') && !/\n\/about/.test(headersN), '_headers: /about takes the one rule for every path, the same headers as the game page');
    let msg = '';
    try { aboutPage('', '/preview.jpg', tpl.replace('</body>', '<script>x()</script></body>')); } catch (e) { msg = e.message; }
    ok(/must have no script/.test(msg), 'the build refuses an about page with a script');
    msg = '';
    try { aboutPage('', '/preview.jpg', tpl + '{{OTHER}}'); } catch (e) { msg = e.message; }
    ok(/placeholder/.test(msg), 'the build refuses an about page with a placeholder left');
    ok(!/<link rel="manifest"|serviceWorker/.test(about) && !fs.readFileSync(path.join(distN, 'index.html'), 'utf8').includes('/shots/'), 'the game page is untouched by the about page and the about page installs nothing');
    // the pictures: six from the game, 1920 x 1080 for the press kit and 960 x 540 for the page
    const jpgSize = f => { const b = fs.readFileSync(f); if (b[0] !== 0xff || b[1] !== 0xd8) return null;
      for (let i = 2; i < b.length - 9;) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); } return null; };
    const SHOTS = ['menu', 'muster', 'battle', 'all-against-all', 'woods', 'report'];
    const big = SHOTS.map(n => jpgSize(path.join(distN, 'press', n + '.jpg'))), small = SHOTS.map(n => jpgSize(path.join(distN, 'shots', n + '.jpg')));
    ok(big.every(d => d && d[0] === 1920 && d[1] === 1080), `press/: six JPEG pictures of 1920 x 1080 (${big.map(d => d && d.join('x')).join(', ')})`);
    ok(small.every(d => d && d[0] === 960 && d[1] === 540) && SHOTS.every(n => about.includes(`src="/shots/${n}.jpg"`)), 'shots/: the same six at 960 x 540, each shown on the page');
    const kb = SHOTS.reduce((t, n) => t + fs.statSync(path.join(distN, 'shots', n + '.jpg')).size, 0) / 1024;
    ok(kb < 400, `the page's six pictures weigh ${Math.round(kb)} KB together (under 400)`);
    ok(fs.readFileSync(path.join(distN, 'press', 'crown.svg')).equals(fs.readFileSync(path.join(SITE, 'static', 'favicon.svg'))) &&
      (b => b.toString('hex', 0, 8) === '89504e470d0a1a0a' && b.readUInt32BE(16) === 1024 && b.readUInt32BE(20) === 1024)(fs.readFileSync(path.join(distN, 'press', 'crown-1024.png'))),
      'press/: the crown emblem as crown.svg (the favicon itself) and crown-1024.png (1024 x 1024)');
    const press = fs.readFileSync(path.join(distN, 'press', 'press.md'), 'utf8');
    ok(['## In one line', '## In one paragraph', '## Features', '## Players', '## Platforms and browsers', '## Contact'].every(h => press.includes(h)) &&
      SHOTS.every(n => press.includes('`' + n + '.jpg`')), 'press.md: one line, one paragraph, features, players, browsers, contact, and every picture listed');
    const kit = [about, press, tpl, fs.readFileSync(path.join(SITE, 'tests', 'screenshots.mjs'), 'utf8')].join('\n');
    ok(!/\bAlexander\b|GSC|Ubisoft|2004/i.test(kit), 'neither the page, the fact sheet nor the picture script names another game or its publisher');
  }

  // the real game file was read, never written
  ok(fs.readFileSync(GAME).equals(gameBefore), 'the real game file is unchanged');
} catch (e) {
  console.log('FAIL  unexpected error: ' + (e.stack || e.message));
  failed++;
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}

console.log(failed ? `${failed} of ${passed + failed} build tests failed` : `all ${passed} build tests passed`);
process.exit(failed ? 1 : 0);
