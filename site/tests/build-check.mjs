// Checks the built page (step 1.4). Quick: about a second. Builds first.
//   node tests/build-check.mjs
// - the game's script is in the page byte for byte, once;
// - the page holds no test code, and exactly four scripts: the wrapper's two, the room stand-in and the game's;
// - the production page has none of the stand-in's bad-connection settings (TT3); a --test build has them;
// - every inline script's hash is in the content policy in dist/_headers, and nothing else is allowed to run;
// - the build refuses a source with a doctype, <html>/<head>/<body>, a second script or test code.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, splitSource, sha256, HARNESS, shimSource } from '../build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.join(here, '..');
let failed = 0;
const ok = (cond, what) => { console.log((cond ? 'pass  ' : 'FAIL  ') + what); if (!cond) failed++; };

const r = build();
const src = fs.readFileSync(path.join(site, '..', 'gaugamela-poc', 'index.html'), 'utf8');
const html = fs.readFileSync(path.join(site, 'dist', 'index.html'), 'utf8');
const headers = fs.readFileSync(path.join(site, 'dist', '_headers'), 'utf8');

const game = src.slice(src.indexOf('<script>'));
ok(html.includes(game) && html.indexOf(game) === html.lastIndexOf(game), "the game's script is in the page byte for byte, once");
ok(html.endsWith(game + '</body>\n</html>\n'), "the game's script is the last thing in the body");
ok(!HARNESS.test(html), 'no test code in the page');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
ok((html.match(/<script[\s>]/gi) || []).length === 4 && scripts.length === 4, 'four scripts: wrapper head, wrapper page, room stand-in, game');
ok(scripts[2] === '\n' + shimSource(false) && /window, 'claude'/.test(scripts[2]), 'the room stand-in comes just before the game');
ok(!/TT3|__net|slowIn|[?&]net=|URLSearchParams/.test(html), 'no bad-connection settings in the production page');
ok(/__net/.test(shimSource(true)) && !/__net/.test(shimSource(false)), 'a test build keeps them');
ok(/<script>\nwindow\.__BUILD = "[^"]+";/.test(html), 'window.__BUILD is set before the game: ' + r.version);
const csp = (headers.match(/Content-Security-Policy: (.*)/) || [])[1] || '';
const scriptSrc = (csp.match(/script-src ([^;]*)/) || [])[1] || '';
ok(scripts.every(s => scriptSrc.includes(`'sha256-${sha256(s)}'`)), 'every inline script is allowed by its hash');
ok(!/unsafe-inline|unsafe-eval|https?:|\*/.test(scriptSrc), 'scripts allowed by hash only');
ok(/frame-ancestors 'none'/.test(csp) && /X-Frame-Options: DENY/.test(headers), 'other sites may not frame the page');
ok(/^<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">/.test(html), 'doctype, html lang, head, charset first');
ok((html.match(/<meta name="description"/g) || []).length === 1, 'one description');
ok(html.includes('name="viewport"') && html.includes('rel="icon"') && html.includes('og:image'), 'viewport, icon and link-preview tags');
ok(r.ownFonts ? !html.includes('fonts.googleapis.com') && !csp.includes('google') : html.includes('fonts.googleapis.com'),
  r.ownFonts ? 'own fonts: no Google Fonts link' : 'no own fonts yet: Google Fonts link kept');

// Visitor counts (issue 30): the content policy is exactly what it was before them (only the script hashes change with
// the page; `connect-src 'self'` already lets the page reach /v), the page's only counting code is the wrapper's one
// bodyless POST to /v with its failure ignored, the About dialog says what is counted, and the page itself is a static
// file: the Worker never runs first for it (that would spend the free plan's Worker requests on every page load).
ok(csp.replace(/script-src [^;]*/, 'script-src HASHES') === "default-src 'self'; script-src HASHES; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src blob: 'self'; manifest-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'none'"
  && headers.replace(/Content-Security-Policy: .*/, 'CSP') === '/*\n  CSP\n  X-Frame-Options: DENY\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n/sw.js\n  Cache-Control: no-cache\n',
  "the content policy and the other headers are unchanged by the visitor counts (issue 117 added only worker-src 'self', manifest-src 'self' and /sw.js's Cache-Control)");
ok(!/sendBeacon|\/stats|analytics|document\.cookie/i.test(html), 'the page has no other counting code (no beacon, no /stats, no analytics, no cookie)');
ok((html.match(/fetch\('\/v'/g) || []).length === 1 && html.includes("try { fetch('/v', { method: 'POST', keepalive: true, credentials: 'omit', cache: 'no-store' }).catch(function () {}); } catch (e)"),
  'the page sends one bodyless POST /v, with every failure ignored');
// Battle counts (issue 130): the wrapper's one place that sends them, a bodyless POST /b with its failure ignored and
// nothing sent offline; the keys it may send are exactly the Worker's list; the content policy above is unchanged
ok((html.match(/fetch\('\/b\?'/g) || []).length === 1 && html.includes("if (navigator.onLine === false) return false;\n    try { fetch('/b?' + what, { method: 'POST', keepalive: true, credentials: 'omit', cache: 'no-store' }).catch(function () {}); return true; } catch (e)"),
  'the page sends battle counts from one place, a bodyless POST /b, nothing while offline, every failure ignored');
{
  const kinds = /var KINDS = (\[[^\]]*\]);/.exec(html), wk = /export const BATTLE_KINDS = (\[[^\]]*\]);/.exec(fs.readFileSync(path.join(site, 'worker.js'), 'utf8'));
  ok(!!kinds && !!wk && kinds[1] === wk[1], 'the battle kinds the page may send are exactly the Worker\'s list');
}
ok(/The site counts page visits, games hosted, friends joining and battles played, as daily totals only\. Nothing about you is kept\./.test(html),
  'the About dialog says what is counted');
const wr = JSON.parse(fs.readFileSync(path.join(site, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
ok(JSON.stringify(Object.keys(wr.assets)) === '["directory"]' && wr.assets.directory === './dist', 'every file, the page too, is served before the Worker (no run_worker_first)');

const refuses = (bad, what) => { let threw = false; try { splitSource(bad); } catch { threw = true; } ok(threw, 'refuses a source with ' + what); };
refuses('<!doctype html>\n' + src, 'a doctype');
refuses(src.replace('<style>', '<head><style>'), 'a <head> tag');
refuses(src + '<script>window.claude = {}</script>', 'a second script');
refuses(src.replace('// ---------- loop', '// mock room\n// ---------- loop'), 'test code');
ok((() => { try { splitSource(src); return true; } catch { return false; } })(), 'accepts the game file as it is');

console.log(failed ? `${failed} check(s) failed` : 'all build checks passed');
process.exit(failed ? 1 : 0);
