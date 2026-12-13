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
import { build, TT3 } from '../build.mjs';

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
  ok(/^\/\*\n {2}Content-Security-Policy: .*\n {2}X-Frame-Options: DENY\n {2}X-Content-Type-Options: nosniff\n {2}Referrer-Policy: no-referrer\n$/.test(headersN),
    '_headers: one rule for every path with the policy and three more headers');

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
