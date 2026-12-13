// TT5: battles without a screen. Runs a game page's <script> as one function with stand-in document and window
// objects, and returns an eval function inside its scope, so tests can read and drive the game's own variables.
// (Not vm.createContext: global lookups in a vm context made battles six times slower.)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '../../..');
export const GAME = path.join(ROOT, 'gaugamela-poc', 'index.html');
export const CLASSIC = path.join(ROOT, 'gaugamela-poc', 'classic.html');

// seeded random numbers, so a battle can be repeated exactly
export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// an object that answers every property read and every call with itself: enough of a page for the game to load
export function stub() {
  const f = function () { return P; };
  const P = new Proxy(f, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return h => h === 'number' ? 0 : '';
      if (k === 'then') return undefined;
      if (k === 'length') return 0;
      if (k === Symbol.iterator) return function* () {};
      if (typeof k === 'symbol') return t[k];
      if (t.__s && k in t.__s) return t.__s[k];
      return P;
    },
    set(t, k, v) { (t.__s || (t.__s = {}))[k] = v; return true; },
    apply() { return P; }, construct() { return P; },
  });
  return P;
}

// the game's own script: the last <script> block of the page
export function scriptOf(file) {
  const html = fs.readFileSync(file, 'utf8');
  const end = html.lastIndexOf('</script>'), start = html.lastIndexOf('<script>', end);
  return html.slice(start + 8, end);
}

// opts.extra: code appended inside the game's scope
// opts.claude: a stand-in for the artifact host (online tests)
// opts.search: the page address's query string (e.g. '?debug=1')
// opts.now: a clock function used for performance.now() inside the game
export function load(file = GAME, opts = {}) {
  const code = scriptOf(file);
  const doc = { getElementById: () => stub(), querySelector: () => stub(), querySelectorAll: () => [], createElement: () => stub(),
    addEventListener() {}, body: stub(), documentElement: stub(), fonts: { ready: Promise.resolve(), load: () => Promise.resolve() },
    visibilityState: 'visible', hidden: false };
  const storage = { getItem: () => null, setItem() {}, removeItem() {} };
  const location = { search: opts.search || '', href: '', hash: '', protocol: 'file:', hostname: '', reload() {} };
  const win = { document: doc, innerWidth: 1600, innerHeight: 1000, devicePixelRatio: 1, addEventListener() {}, removeEventListener() {},
    localStorage: storage, location, navigator: { userAgent: 'node' } };
  if (opts.claude) win.claude = opts.claude;
  win.window = win;
  const names = { document: doc, window: win, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, innerWidth: 1600, innerHeight: 1000, devicePixelRatio: 1,
    addEventListener() {}, removeEventListener() {}, localStorage: storage, location, navigator: win.navigator,
    Image: function () { return stub(); }, OffscreenCanvas: function () { return stub(); }, Path2D: function () { return stub(); },
    matchMedia: () => ({ matches: false, addEventListener() {} }), getComputedStyle: () => stub(),
    ResizeObserver: function () { return { observe() {} }; }, alert() {}, confirm: () => false };
  if (opts.now) names.performance = { now: opts.now };
  // the source name lets V8's coverage (npm run coverage) tell this script from others; it is added here, never in the game file
  const name = path.relative(ROOT, file).split(path.sep).join('/');
  const fn = new Function(...Object.keys(names), code + '\n' + (opts.extra || '') + '\n;return s => eval(s);\n//# sourceURL=' + name);
  const E = fn(...Object.values(names));
  E.window = win;
  return E;
}
