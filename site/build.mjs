// Builds the website's page from the game (step 1.4). Node only, no dependencies.
//   node build.mjs            (or: npm run build)
//   node build.mjs --test     the same, keeping the room stand-in's bad-connection settings (TT3) for tests on this computer
// Reads ../gaugamela-poc/index.html and writes dist/: index.html, _headers, and everything in static/ (icon, preview, fonts).
// The game's script goes into the page byte for byte; tests/build-check.mjs checks that.
// SITE_URL (for example https://field-of-kings.example.workers.dev) makes the link-preview image address absolute;
// without it the address is relative, which link previews may not show.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '..', 'gaugamela-poc', 'index.html');
const DIST_DIR = path.join(here, 'dist');
const STATIC = path.join(here, 'static');
const W = f => fs.readFileSync(path.join(here, 'wrapper', f), 'utf8');

// Words that only a test page would contain. The game has none of them.
export const HARNESS = /mock|srcdoc|harness|__test|_mp-test/i;

function fail(msg) { throw new Error('build failed: ' + msg); }
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// A script's hash for the content policy. Browsers turn CRLF and CR into LF before reading a page (the game file has
// Windows line endings), and hash the script as they read it, so the hash is taken the same way.
export const sha256 = s => crypto.createHash('sha256').update(s.replace(/\r\n?/g, '\n'), 'utf8').digest('base64');

function version() {
  const pkg = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));
  let v = pkg.version;
  try {
    const root = path.join(here, '..');
    const hash = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['status', '--porcelain', '--', 'gaugamela-poc/index.html', 'site/build.mjs', 'site/wrapper', 'site/static', 'site/room-shim.js'],
      { cwd: root, encoding: 'utf8' }).trim();
    v += '+' + hash + (dirty ? '-changed' : '');
  } catch { /* no git: the package version alone */ }
  return v;
}

// Splits the game file into its head part, its page HTML and its one script, and checks it is what we expect.
export function splitSource(src) {
  if (/<!doctype|<html[\s>]|<head[\s>]|<body[\s>]/i.test(src)) fail('the game file has a doctype, <html>, <head> or <body> tag; it must have none');
  if (HARNESS.test(src)) fail('the game file contains test code (' + src.match(HARNESS)[0] + ')');
  const scripts = src.match(/<script[\s>]/gi) || [];
  if (scripts.length !== 1) fail(`the game file has ${scripts.length} <script> blocks; expected 1`);
  const styleEnd = src.indexOf('</style>');
  if (styleEnd < 0) fail('no </style> in the game file');
  let headEnd = styleEnd + '</style>'.length;
  if (src.startsWith('\r\n', headEnd)) headEnd += 2; else if (src[headEnd] === '\n') headEnd += 1;
  const head = src.slice(0, headEnd);
  const styleStart = head.indexOf('<style>');
  const tags = head.slice(0, styleStart);
  // The head part may hold only these tags: charset, title, description, the font link.
  const leftover = tags.replace(/<meta charset="utf-8">|<title>[^<]*<\/title>|<meta name="description" content="[^"]*">|<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/[^"]*">|\s/g, '');
  if (leftover) fail('unexpected tags before <style>: ' + leftover.slice(0, 80));
  const scriptStart = src.indexOf('<script>');
  if (scriptStart < headEnd) fail('the script is not after the style');
  const description = (tags.match(/<meta name="description" content="([^"]*)">/) || [])[1];
  const title = (tags.match(/<title>([^<]*)<\/title>/) || [])[1];
  if (!description || !title) fail('the game file needs a <title> and a description');
  return { tags, style: head.slice(styleStart), body: src.slice(headEnd, scriptStart), game: src.slice(scriptStart), title, description };
}

// The room stand-in (step 2.2). Its test settings for a bad connection sit between /*TT3*/ and /*/TT3*/ and are cut
// out unless the build is for tests.
export const TT3 = /\/\*TT3\*\/[\s\S]*?\/\*\/TT3\*\/\n?/g;
export function shimSource(test) {
  const src = fs.readFileSync(path.join(here, 'room-shim.js'), 'utf8');
  const out = test ? src : src.replace(TT3, '');
  if (!test && /TT3|__net|\bNET\b|slowIn|slowOut/.test(out)) fail('room-shim.js: test settings left in the production build');
  if (HARNESS.test(out)) fail('room-shim.js contains test words (' + out.match(HARNESS)[0] + ')');
  return out;
}

// The service worker (issue 117): wrapper/sw.js with the build's version and the files it keeps for offline play: the
// page, the app's manifest and icons, and the fonts. A new version means a new worker, which keeps the new files.
export const KEEP_FILES = ['manifest.webmanifest', 'favicon.svg', 'icon-192.png', 'icon-512.png'];
export function serviceWorker(dist, v) {
  const fonts = fs.existsSync(path.join(dist, 'fonts')) ? fs.readdirSync(path.join(dist, 'fonts')).filter(f => f.endsWith('.woff2')).sort().map(f => 'fonts/' + f) : [];
  const keep = ['/'].concat(KEEP_FILES.filter(f => fs.existsSync(path.join(dist, f))), fonts).map(f => f === '/' ? f : '/' + f);
  return W('sw.js').replace('{{VERSION}}', v.replace(/[^\w.+-]/g, '')).replace('{{FILES}}', JSON.stringify(keep));
}

// The page for strangers (issue 131): wrapper/about.html, a page of its own with no script at all, so the site's one
// content policy (scripts by hash only) covers it as it is; served at /about (Cloudflare serves about.html there, and so
// does tests/serve.mjs). Its fonts are the site's own (the same @font-face as the game page) and its pictures are
// static/shots/, made by tests/screenshots.mjs. Nothing of it is added to the game page.
export function aboutPage(fontStyle, image, tpl = W('about.html')) {
  const html = tpl.replace('{{FONTS}}', fontStyle).replace('{{IMAGE}}', esc(image));
  if (/<script/i.test(html)) fail('wrapper/about.html must have no script');
  if (/\{\{/.test(html)) fail('wrapper/about.html has a placeholder left');
  return html;
}

// `src` and `dist` exist for tests/unit-build.mjs (an altered copy of the game file, output in a temporary folder);
// left out, the build reads the game file and writes dist/ as always.
export function build({ test = false, src: srcFile = SRC, dist: DIST = DIST_DIR } = {}) {
  const src = fs.readFileSync(srcFile, 'utf8');
  const s = splitSource(src);
  const v = version();
  const siteUrl = (process.env.SITE_URL || '').replace(/\/$/, '');
  const fontsCss = path.join(STATIC, 'fonts', 'fonts.css');
  const ownFonts = fs.existsSync(fontsCss);
  if (!ownFonts) console.warn('note: static/fonts/fonts.css is missing, so the page keeps the Google Fonts link');

  const tags = ownFonts ? s.tags.replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/[^"]*">\r?\n?/, '') : s.tags;
  const fontStyle = ownFonts ? '<style>\n' + fs.readFileSync(fontsCss, 'utf8').trim() + '\n</style>\n' : '';
  const headJs = `window.__BUILD = ${JSON.stringify(v)};\n` + W('head.js');
  const pageJs = W('page.js') + W('app.js');   // app.js: the service worker's registration and the offline note (issue 117)
  const shimJs = shimSource(test);
  const fontLine = ownFonts
    ? 'The lettering is Cinzel and Inter, both under the SIL Open Font License, served by this site.'
    : 'The lettering is Cinzel and Inter, both under the SIL Open Font License, loaded from Google Fonts.';
  const image = (siteUrl || '') + '/preview.jpg';

  const html =
    '<!doctype html>\n<html lang="en">\n<head>\n' +
    tags +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<meta name="theme-color" content="#15120d">\n' +
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml">\n' +
    '<link rel="manifest" href="/manifest.webmanifest">\n' +
    `<meta property="og:type" content="website">\n<meta property="og:title" content="${esc(s.title)}">\n` +
    `<meta property="og:description" content="${esc(s.description)}">\n` +
    (siteUrl ? `<meta property="og:url" content="${esc(siteUrl)}/">\n` : '') +
    `<meta property="og:image" content="${esc(image)}">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n` +
    `<meta property="og:image:alt" content="Two armies drawn up for battle in Field of Kings">\n` +
    '<meta name="twitter:card" content="summary_large_image">\n' +
    fontStyle +
    s.style +
    '<style>\n' + W('wrapper.css') + '</style>\n' +
    '<script>\n' + headJs + '</script>\n' +
    '</head>\n<body>\n' +
    s.body +
    W('body.html').replace('{{FONT_LINE}}', fontLine) +
    '<script>\n' + pageJs + '</script>\n' +
    '<script>\n' + shimJs + '</script>\n' +
    s.game +
    '</body>\n</html>\n';

  // Every inline script, for the content policy (scripts are allowed by hash only).
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${sha256(m[1])}'`);
  const csp = [
    "default-src 'self'",
    `script-src ${hashes.join(' ')}`,
    "style-src 'self' 'unsafe-inline'" + (ownFonts ? '' : ' https://fonts.googleapis.com'),
    "font-src 'self'" + (ownFonts ? '' : ' https://fonts.gstatic.com'),
    "img-src 'self' data:",
    "connect-src 'self'",
    "worker-src blob: 'self'",   // blob: the host's timer while its tab is hidden (step 3.1); 'self': the service worker (issue 117)
    "manifest-src 'self'",
    "base-uri 'none'", "object-src 'none'", "form-action 'none'", "frame-ancestors 'none'",
  ].join('; ');
  const headers = '/*\n' +
    `  Content-Security-Policy: ${csp}\n` +
    '  X-Frame-Options: DENY\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n' +
    // the service worker is always checked with the site, so a new build's worker takes over at the next start
    '/sw.js\n  Cache-Control: no-cache\n';

  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  if (fs.existsSync(STATIC)) fs.cpSync(STATIC, DIST, { recursive: true });
  fs.writeFileSync(path.join(DIST, 'index.html'), html);
  fs.writeFileSync(path.join(DIST, '_headers'), headers);
  fs.writeFileSync(path.join(DIST, 'sw.js'), serviceWorker(DIST, v));
  fs.writeFileSync(path.join(DIST, 'about.html'), aboutPage(fontStyle, image));
  for (const need of ['favicon.svg', 'preview.jpg']) if (!fs.existsSync(path.join(DIST, need))) console.warn(`note: static/${need} is missing`);
  return { version: v, bytes: Buffer.byteLength(html), hashes: hashes.length, ownFonts, test };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let r;
  try { r = build({ test: process.argv.includes('--test') }); } catch (e) { console.error(e.message); process.exit(1); }
  console.log(`built dist/index.html: ${r.bytes} bytes, version ${r.version}, ${r.hashes} inline scripts, ${r.ownFonts ? 'own fonts' : 'Google Fonts'}${r.test ? ', TEST build (bad-connection settings kept)' : ''}`);
}
