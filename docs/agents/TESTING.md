# Testing guide

Which tests exist, when to run them, how to write new ones, and the coverage rule. Companion to [GUIDELINES.md](GUIDELINES.md) and [INSTRUCTIONS.md](INSTRUCTIONS.md). Details and every measured number: `CLAUDE.md` ("Testing", "Website") and `site/tests/RESULTS.md`.

All commands run in `site/` after `npm ci`.

## The standing checks (always)

| When | Command | Time | What it proves |
|---|---|---|---|
| After every change to `gaugamela-poc/index.html` | `node tests/t1.mjs 1.1` | about 10 s | Classic battles are identical to `classic.html` (seeded, six battles) |
| After changes near `frame`, `sendSnap`, `applySnap`, `replicaUpdate` | `node tests/t1.mjs 1.4 1.6 1.7` | about 15 s | Friends' pages still follow the host, and their battle report and end screen end when the host's does (T1.6, T1.7) |
| After any change in `site/` or to the game file | `node tests/build-check.mjs` | seconds | The site still builds and the content policy matches |
| After any change to `site/build.mjs`, `site/wrapper/` or `site/room-shim.js` | `node tests/unit-build.mjs` | about a second | The build refuses every forbidden tag, a second script and each test word (altered copies in a temporary folder); script hashes after CRLF to LF; `window.__BUILD` with `-changed`; the `/*TT3*/` cut (issue 8) |
| After any change to the game file | `npm run test:unit` (`tests/unit-game.mjs`) | under a second | The pure helpers (rules, army building, specs, field, flood, names, lineups) give their exact results |

GitHub runs build-check, unit-build, the unit tests of the game's helpers, T1.1 and the relay and stand-in unit tests on every push and pull request (`.github/workflows/checks.yml`, about half a minute), and the seeded scenarios on pull requests that touch the game file or the scenarios; a red mark there is the same as a red standing check. Pull requests that touch `gaugamela-poc/index.html` or `site/` also run the browser suites (`.github/workflows/browser.yml`, also by hand): `e2e.mjs` in Chromium, Firefox and WebKit (perf in Chromium under xvfb) and `online.mjs` once per browser (`--browser=`). There `PERF_REPORT_ONLY=1` prints the targets that depend on the computer (T3.1 to T3.5 frames a second and milliseconds, T3.6 load times, T6.3 camera speed; in `online.mjs` T4.1, T4.2 jumps, T4.3, T4.4, T4.7 and how soon a pause shows, since one runner plays every page) as `miss`/`MISS` without failing; on Windows they stay strict. A red standing check blocks everything else. Fix the cause; never change `classic.html` or loosen the check.

## The suites, by the area you changed

| Area changed | Run | Time | Heavy? |
|---|---|---|---|
| Battle rules, combat, movement, computer | `npm test` (build-check + T1.1 to T1.5) | about 4 min, 14 threads | yes |
| Any change to the game file | `npm run test:scenarios` (15 seeded battles: every mode, stratagem and extra, compared with `tests/scenarios.json`; `--update` rewrites them only when a change was meant to alter battles, and the pull request must say so and why) | about 40 s, 3 threads | no |
| Menu, HUD, input, storage, drawing | `node tests/e2e.mjs` (groups: solo, input, storage, touch, refresh, menu, muster, orders, turned, endscreen, lesson, tablet, about, perf) | about 6 min | medium |
| Online play in the game file | `npm run test:online` (duel, team4, team6, ffa7, team8; `--fog`, `--flood`, `--net=`) | about 4 min | medium |
| Relay (`worker.js`) or stand-in (`room-shim.js`) | `npm run test:relay-unit` (`tests/unit-relay.mjs`: both in plain Node with a fake clock, every limit and drop-out case; also in CI), then `npm run test:relay` (T2.1 to T2.9 against the real runtime; shorten with `--minutes=` and `--rooms-minutes=`) | under 1 s; 25 min full | no; yes |
| Drop-outs, limits, slow or hidden pages | `npm run test:trouble` | long | yes |
| Long play | `npm run test:soak` | 30 min | yes |
| After a deploy (owner only) | `npm run test:live` | minutes | no |

**Heavy runs on the owner's computer need the owner's yes first**: say what will run, how long, and how much of the machine it takes. In a cloud session or in CI you may run them freely.

Known limits: on the owner's Windows computer Smart App Control blocks Playwright's Firefox and its full Chromium; window-less Chromium and WebKit run, and real-window tests (e2e `perf`, trouble `hidden`) use Edge. On other systems those tests use Playwright's Chromium in a window (on Linux without a screen: `xvfb-run -a node tests/e2e.mjs perf`). Firefox runs only on GitHub's Linux runner (`browser.yml`). When several runs share a computer, `--port=` moves `e2e.mjs`'s server (default 8790) and `online.mjs`'s relay (default 8795).

## Writing a new test

- Put it in `site/tests/`. Reuse the helpers in `site/tests/lib/` (`load.mjs` runs the game script in Node, `harness.mjs` drives battles, `players.mjs` scripted players, `relay.mjs` starts the local relay, `pool.mjs` worker threads) and `site/tests/e2e/lib.mjs` (browser).
- **Never put test code in the game file.** No hooks, no test words (the build refuses them). Tests reach in from outside.
- Seed `Math.random` (mulberry32) so a battle repeats exactly. Compare winner, length, losses and a hash of final positions.
- Run the game in Node as `new Function(...)` with stub `document`/`window`, not in `vm.createContext` (six times slower).
- A test states its target as a number or an exact outcome, prints what it measured, and exits non-zero on failure.
- Balance questions need hundreds of seeded battles, computer on every side as `'peer'` (no level handicap). One battle proves nothing: the map and one unit more or less swing results widely.
- Record new measured numbers in `site/tests/RESULTS.md` with date and commit.

## What to test for each kind of change

| Change | Minimum tests |
|---|---|
| New rule or extra | Unit test of its pure helpers; a seeded battle with it on that ends; T1.1 with it off |
| Computer behaviour | Seeded computer-only battles before and after, with the numbers; all battles end |
| Online message or snapshot field | An `online.mjs` check that every page agrees; largest presence write still under 4,096 bytes |
| Relay or stand-in | A scripted-player case in `t2.mjs` or a unit test; limits still enforced |
| Menu, HUD, input | An `e2e.mjs` check in the matching group, at 1366 × 768 and one narrow size |
| Bug fix | A test that fails before the fix and passes after |

## Coverage

**Project goal: at least 70% line coverage, overall and for each of the four parts below, checked on every pull request.** The purpose is stability: a change that breaks the game should turn a test red.

| Part | File | How it is measured |
|---|---|---|
| Game | the script in `gaugamela-poc/index.html` | Chromium's own coverage (Playwright `page.coverage`) collected while the browser suites run, joined with the Node battle tests |
| Relay | `site/worker.js` | unit tests with stand-in sockets and storage, under V8 coverage |
| Stand-in | `site/room-shim.js` | it already runs in Node through `tests/lib/players.mjs`; V8 coverage |
| Build | `site/build.mjs` | V8 coverage of `build-check.mjs` and build tests |

Rules for every pull request:

1. **Coverage never goes down.** A pull request that lowers the overall figure or any part's figure is not done.
2. **New code comes with tests.** Aim for 80% of the lines you add.
3. **No gaming.** Do not exclude files or lines to reach the number, and do not write tests that run code without checking its result. Excluding something needs a written reason in the pull request.
4. Coverage is a floor, not the goal. The standing checks and the acceptance criteria still decide whether the work is right.

**The gate** (issue 9, 14 Dec 2026): `npm run coverage` (both forms, and `-- --report`) ends with exit code 1 when overall or any of the four parts is under 70%, or when a figure is more than one point below the floor stored in `site/tests/coverage-floor.json`; it prints "Coverage gate passed" or "Coverage gate FAILED" with each reason. GitHub Actions is switched off for this repository (billing), so **run `npm run coverage -- --quick` in `site/` in the session before opening a pull request that touches the game file or `site/`**, and put its table in the pull request. The `coverage` job of the workflow `.github/workflows/browser.yml` (disabled with it while Actions is off) runs the same command on such pull requests and writes the table and the verdict to the run summary (`$GITHUB_STEP_SUMMARY`), but it only runs if Actions is switched on again. When coverage rises, raise the floor with `npm run coverage -- --quick --raise-floor` (it never lowers a figure, and writes only when the gate passes) and commit the file; never lower it by hand. No file or line is excluded from the count.

Current figures (the floor), 14 Dec 2026, commit 50061bb (main, after issue 6), quick form, Linux cloud session (4 shared cores, Playwright's Chromium), 6 minutes:

| Part | Lines with code | Covered | Percent |
|---|---|---|---|
| Game (`gaugamela-poc/index.html` script) | 4,112 | 3,679 | 89.5% |
| Relay (`site/worker.js`) | 136 | 136 | 100.0% |
| Stand-in (`site/room-shim.js`) | 168 | 168 | 100.0% |
| Build (`site/build.mjs`) | 117 | 114 | 97.4% |
| **Overall** | 4,533 | 4,097 | **90.4%** |

The report (issue 3):

- **Command**: `npm run coverage -- --quick` in `site/` (about 4 minutes: build-check, unit-build, the unit tests, the relay and stand-in unit tests, T1.1 and T1.4/T1.5, T2.1, T2.4, T2.6 to T2.9, the e2e groups solo, input, storage, touch, refresh, menu, muster, orders, turned, endscreen, lesson and tablet in Chromium, the online duel). `npm run coverage` is the full form (all of T1 and T2, every e2e group, every online game; T2 alone takes about 25 minutes). `npm run coverage -- --report` prints the report again without running tests.
- **Output**: a table on the console (part, lines, covered, percent, overall, and the ten largest gaps in the game script), `site/coverage/summary.json`, `site/coverage/lcov.info` (open with any lcov viewer) and each suite's log in `site/coverage/logs/`. `site/coverage/` is not committed.
- **How**: Node tests run under `NODE_V8_COVERAGE`; `tests/lib/load.mjs` and `tests/lib/players.mjs` give the game's script and the stand-in a source name (`//# sourceURL=`, added by the loader, never in the game file) so V8 reports them by name. Browser tests run with `COVERAGE=1`: every Chromium page records Playwright's `page.coverage` (`coverPage` in `tests/e2e/lib.mjs`; Firefox and WebKit have no such report). All reports are joined: a line is covered when any test reached it. A line counts when it has code: blank lines, comment-only lines and lines of only closing brackets do not. A suite whose checks fail still counts for coverage, and the runner lists it.
- **The relay** (`site/worker.js`) runs inside `wrangler dev`'s own runtime, which neither kind of coverage sees; it counts what `tests/unit-relay.mjs` reaches by importing the file in Node (issue 7, 13 Dec 2026: `cloudflare:workers` resolved to a stand-in by a module hook, the Durable Object's context, `WebSocketPair` and `Response` faked). Plain Node was chosen over `@cloudflare/vitest-pool-workers`: no new dependency, its V8 coverage joins this report (the pool's goes through istanbul), and a fake clock passes the 10 s and 15 s drop-out waits at once. The real runtime stays covered by `npm run test:relay`.

Earlier baseline, 13 Dec 2026, commit 0b99101 (main) plus this report's test changes (game file unchanged), quick form, Linux cloud session (4 shared cores, Node 22.23, Playwright's Chromium), two runs:

| Part | Lines with code | Covered | Percent (run 1 / run 2) |
|---|---|---|---|
| Game (`gaugamela-poc/index.html` script) | 3,950 | 3,153 / 3,170 | 79.8% / 80.3% |
| Relay (`site/worker.js`) | 136 | 0 | 0.0% |
| Stand-in (`site/room-shim.js`) | 168 | 162 | 96.4% |
| Build (`site/build.mjs`) | 117 | 114 | 97.4% |
| **Overall** | 4,371 | 3,429 / 3,446 | **78.4% / 78.8%** |

After issue 7 (13 Dec 2026, `tests/unit-relay.mjs` added to both forms; quick form, one run): relay 136 of 136 (100.0%), stand-in 168 of 168 (100.0%), game 79.3%, build 97.4%, overall 81.2%. Every part is now above 70%.

Reports joined in both runs (Node / browser pages): game 3 / 11, stand-in 2 / 11, build 3 / 0. Every browser page runs both the game and the stand-in, so the two browser counts must be equal; the runner prints a warning when they are not. (A first measurement had game 9 against stand-in 11 and 75%: `startRelay` had found another checkout's relay on the online test's port and the duel's pages ran that checkout's game. `startRelay` now takes the next free port and waits for this checkout's own page.) The browser suites bring most of the game's figure; the relay is the part below 70%. Ten largest gaps in the game script (run 2; uncovered lines counted in the innermost named function):

| Function (line in `index.html`) | Uncovered lines with code | Lines with code in it |
|---|---|---|
| `render` (2473) | 49 | 236 |
| `drawFigure` (2288) | 39 | 113 |
| `drawObjectives` (2794) | 34 | 36 |
| `giveOrder` (3002), orders from keys and the command bar: never ran | 32 | 32 |
| `onPeersN` (4489), the new modes' online play | 27 | 66 |
| `updateObjectives` (1359): never ran | 25 | 25 |
| `updateSight` (1642), the computer's fog of war: never ran | 23 | 23 |
| `makeObjectives` (1334): never ran | 19 | 19 |
| `drawFlood` (1258): never ran | 16 | 16 |
| `updateFog` (1602) | 16 | 28 |
