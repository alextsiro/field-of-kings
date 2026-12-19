// A small static file server for testing on this computer only (Node, no dependencies).
//   node tests/serve.mjs [port] [root]
// Defaults: port 8787 (the port `wrangler dev` also uses: stop one before starting the other), root = the project folder,
// so http://localhost:8787/gaugamela-poc/index.html?debug=1 opens the game's source and /site/dist/ the built page.
// It listens on 127.0.0.1 only, serves files under the root and nothing else, and never lists folders.
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2]) || 8787;
const root = path.resolve(process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : path.join(here, '..', '..'));

// the battle counts a page may send (a copy of worker.js's BATTLES, which cannot be imported here: it needs workerd;
// unit-relay.mjs checks the two lists are the same)
export const BATTLE_KINDS = ['solo-classic', 'solo-team', 'solo-bots', 'solo-ffa', 'solo-challenge', 'solo-lesson', 'online-classic', 'online-team', 'online-bots', 'online-ffa'];
const BATTLES = [...BATTLE_KINDS.map(k => 'started-' + k), ...BATTLE_KINDS.map(k => 'finished-' + k)];

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};
// Never serve the original game's material, even on this computer.
const BLOCKED = ['Alexander_Win_ISO_EN', 'Extracted Assets', 'tools', '.git', 'node_modules'];

// A `_headers` file in the root (as build.mjs writes into dist/) is applied as Cloudflare does: a line with a path
// pattern (`/*` or an exact path), then indented `Name: value` lines. Read on every request, so a rebuild needs no restart.
function headerRules(r) {
  let text;
  try { text = fs.readFileSync(path.join(r, '_headers'), 'utf8'); } catch { return []; }
  const rules = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) rules.push({ pattern: line.trim(), headers: {} });
    else if (rules.length) { const i = line.indexOf(':'); rules[rules.length - 1].headers[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  }
  return rules;
}
const matches = (pattern, url) => pattern.endsWith('*') ? url.startsWith(pattern.slice(0, -1)) : url === pattern;

// --save <folder>: also accept `PUT /__save/<name>.png` or `.jpg` and write the body there (for making the preview
// image from the running game). Off unless asked for; PNG and JPEG only, checked by their first bytes; 5 MB at most.
const saveAt = process.argv.indexOf('--save');
const saveDir = saveAt > 0 ? path.resolve(process.argv[saveAt + 1]) : null;

export function startServer(p = port, r = root) {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://x').pathname;
    const save = saveDir && req.method === 'PUT' && pathname.match(/^\/__save\/([a-z0-9-]+\.(png|jpg))$/);
    if (save) {
      const chunks = []; let size = 0;
      req.on('data', c => { size += c.length; if (size > 5e6) req.destroy(); else chunks.push(c); });
      req.on('end', () => {
        const buf = Buffer.concat(chunks);
        const magic = save[2] === 'png' ? '89504e470d0a1a0a' : 'ffd8ff';
        if (!buf.toString('hex', 0, magic.length / 2).startsWith(magic)) { res.writeHead(400).end('not a ' + save[2]); return; }
        fs.mkdirSync(saveDir, { recursive: true });
        fs.writeFileSync(path.join(saveDir, save[1]), buf);
        res.writeHead(200).end('saved ' + buf.length + ' bytes');
      });
      return;
    }
    // the site's page-view count (issue 30): the Worker answers POST /v with 204 and counts it; this stand-in counts in
    // `server.views` so tests can read how many the pages sent, and answers anything else at /v with 405 like the Worker
    if (pathname === '/v') {
      if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }).end(); return; }
      server.views = (server.views || 0) + 1; req.resume(); res.writeHead(204, { 'Cache-Control': 'no-store' }).end(); return;
    }
    // battles started and finished (issue 130): POST /b?<one of the Worker's BATTLES>, answered 204 like the Worker and kept
    // in `server.battles` (the keys in the order sent); anything else at /b gets 405 or 400 like the Worker
    if (pathname === '/b') {
      const key = new URL(req.url, 'http://x').search.slice(1);
      if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }).end(); return; }
      if (!BATTLES.includes(key)) { req.resume(); res.writeHead(400).end(); return; }
      (server.battles = server.battles || []).push(key); req.resume(); res.writeHead(204, { 'Cache-Control': 'no-store' }).end(); return;
    }
    for (const rule of headerRules(r)) if (matches(rule.pattern, pathname)) for (const [k, v] of Object.entries(rule.headers)) res.setHeader(k, v);
    if (pathname === '/_headers') { res.writeHead(404).end('Not found'); return; }
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    if (rel.endsWith('/')) rel += 'index.html';
    let file = path.resolve(r, '.' + rel);
    // a path without an extension is served from its .html file, as Cloudflare's static assets do (/about -> about.html)
    if (!path.extname(rel) && !fs.existsSync(file) && fs.existsSync(file + '.html')) file += '.html';
    const inside = path.relative(r, file);
    if (inside.startsWith('..') || path.isAbsolute(inside) || BLOCKED.some(b => inside.split(path.sep)[0] === b)) {
      res.writeHead(403).end('Forbidden'); return;
    }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
      const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
      // Text is sent brotli-compressed when the browser accepts it, as Cloudflare does, so sizes measured here match the site's.
      if (/^(text\/|image\/svg|application\/(json|manifest))/.test(type) && /\bbr\b/.test(req.headers['accept-encoding'] || '')) {
        const body = zlib.brotliCompressSync(fs.readFileSync(file));
        res.writeHead(200, { 'content-type': type, 'content-encoding': 'br', 'content-length': body.length, 'cache-control': 'no-store', vary: 'accept-encoding' });
        res.end(body); return;
      }
      res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'cache-control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise(resolve => server.listen(p, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().then(() => console.log(`Serving ${root} at http://localhost:${port}/`));
}
