// Line coverage (issue 3): turns V8 coverage (from Node's NODE_V8_COVERAGE and from Chromium through Playwright's
// page.coverage) into the lines of the four parts that ran. Used by tests/coverage.mjs and tests/e2e/lib.mjs.
//
// What counts as a line: a line with code on it. Blank lines, lines that are only a comment and lines that are only
// closing brackets (`}`, `});`, ...) are not counted, in every part alike. A line is covered when any character of code
// on it lies in a block V8 counted at least once.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SITE = path.resolve(HERE, '..', '..');
export const ROOT = path.resolve(SITE, '..');
const TT3 = /\/\*TT3\*\/[\s\S]*?\/\*\/TT3\*\/\n?/g;   // as site/build.mjs: the stand-in's test settings, cut from the normal build

// The four parts. `text` is what is measured; `line0` the file line of its first line (the game's script starts inside
// index.html). `node` says how Node's coverage names the script.
function gamePart() {
  const file = path.join(ROOT, 'gaugamela-poc', 'index.html');
  const html = fs.readFileSync(file, 'utf8');
  const end = html.lastIndexOf('</script>'), start = html.lastIndexOf('<script>', end) + 8;   // as tests/lib/load.mjs
  return { id: 'game', name: 'Game script', file: 'gaugamela-poc/index.html', text: html.slice(start, end),
    line0: html.slice(0, start).split('\n').length, node: url => url === 'gaugamela-poc/index.html' };
}
function filePart(id, name, rel) {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const fileUrl = 'file://' + path.join(ROOT, rel).split(path.sep).join('/').replace(/^\/?/, '/');
  return { id, name, file: rel, text, line0: 1, node: url => url === rel || url === fileUrl || decodeURIComponent(url) === fileUrl };
}
export function parts() {
  return [gamePart(), filePart('relay', 'Relay', 'site/worker.js'), filePart('shim', 'Stand-in', 'site/room-shim.js'),
    filePart('build', 'Build', 'site/build.mjs')];
}

// Lines with code, as 0-based line numbers of `text`. (None of the four files has a comment running over several lines;
// a line that is only /* ... */ comments, like the stand-in's /*TT3*/ markers, does not count.)
export function codeLines(text) {
  const out = [];
  text.split('\n').forEach((raw, i) => {
    let s = raw.trim();
    for (let e; s.startsWith('/*') && (e = s.indexOf('*/')) > 0;) s = s.slice(e + 2).trim();
    if (s.startsWith('//')) s = '';
    if (!/^[})\];,]*$/.test(s)) out.push(i);
  });
  return out;
}

const lineStarts = text => { const a = [0]; for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) a.push(i + 1); return a; };

// Paints V8 block ranges onto `text`. segs: [[srcStart, srcEnd, textStart], ...], the stretches of the script V8 saw
// that are stretches of `text`. Returns the set of lines (0-based) with a counted character of code.
export function hitLines(text, functions, segs) {
  const cnt = new Int32Array(text.length).fill(-1);
  const ranges = [];
  for (const f of functions) for (const r of f.ranges) ranges.push(r);
  ranges.sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);   // outer blocks first, inner ones paint over them
  for (const r of ranges) for (const [s0, s1, t0] of segs) {
    const a = Math.max(r.startOffset, s0), b = Math.min(r.endOffset, s1);
    if (a < b) cnt.fill(r.count, a - s0 + t0, b - s0 + t0);
  }
  const starts = lineStarts(text), hit = new Set();
  for (let ln = 0; ln < starts.length; ln++) {
    const e = ln + 1 < starts.length ? starts[ln + 1] : text.length;
    for (let i = starts[ln]; i < e; i++) if (cnt[i] > 0 && !/\s/.test(text[i])) { hit.add(ln); break; }
  }
  return hit;
}

// A script made with new Function (the game in Node, the stand-in in Node) sits in V8's own wrapper. Its offset is found
// from the named functions: `function name(` starts where V8's range for `name` starts. The most common offset wins.
export function alignDelta(text, functions) {
  const at = new Map(), dup = new Set();
  for (const m of text.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)) { if (at.has(m[1])) dup.add(m[1]); at.set(m[1], m.index); }
  const tally = new Map();
  for (const f of functions) {
    if (!at.has(f.functionName) || dup.has(f.functionName)) continue;
    const d = f.ranges[0].startOffset - at.get(f.functionName);
    tally.set(d, (tally.get(d) || 0) + 1);
  }
  let best = null, n = 0, all = 0;
  for (const [d, c] of tally) { all += c; if (c > n) { n = c; best = d; } }
  return n >= 3 && n * 2 > all ? best : null;
}

// The stretches of `text` inside a script source as Chromium saw it (inline scripts: line ends turned into \n; the
// stand-in of the normal build: its test settings cut out). Returns { text, segs } or null when the part is not in it.
export function locate(part, source) {
  const lf = part.text.replace(/\r\n?/g, '\n');
  for (const t of [part.text, lf]) {
    const i = source.indexOf(t);
    if (i >= 0) return { text: t, segs: [[i, i + t.length, 0]] };
  }
  if (part.id !== 'shim') return null;
  const cut = lf.replace(TT3, ''), i = source.indexOf(cut);
  if (i < 0 || cut === lf) return null;
  const segs = [];
  let t = 0, s = i;
  for (const m of lf.matchAll(TT3)) { segs.push([s, s + m.index - t, t]); s += m.index - t; t = m.index + m[0].length; }
  segs.push([s, s + lf.length - t, t]);
  return { text: lf, segs };
}

// Chromium entries (page.coverage.stopJSCoverage()) to { part: [covered lines] }, joined over every script of every part.
export function fromBrowser(entries, P = parts()) {
  const out = {};
  for (const e of entries) {
    if (!e.source) continue;
    for (const part of P) {
      const loc = locate(part, e.source);
      if (!loc) continue;
      const set = new Set(out[part.id] || []);
      for (const l of hitLines(loc.text, e.functions, loc.segs)) set.add(l);
      out[part.id] = [...set];
    }
  }
  return out;
}

// The named functions of the game's script with their line spans, from any V8 report of it (for the list of largest gaps).
export function functionSpans(text, functions, delta) {
  const starts = lineStarts(text), lineOf = off => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= off) lo = m; else hi = m - 1; } return lo; };
  const out = [];
  for (const f of functions) {
    const r = f.ranges[0], a = r.startOffset - delta, b = r.endOffset - delta;
    if (!f.functionName || a < 0 || b > text.length) continue;
    out.push({ name: f.functionName, from: lineOf(a), to: lineOf(Math.max(a, b - 1)) });
  }
  return out;
}
