# Testing guide

Which tests exist, when to run them, how to write new ones, and the coverage rule. Companion to [GUIDELINES.md](GUIDELINES.md) and [INSTRUCTIONS.md](INSTRUCTIONS.md). Details and every measured number: `CLAUDE.md` ("Testing", "Website") and `site/tests/RESULTS.md`.

All commands run in `site/` after `npm ci`.

## The standing checks (always)

| When | Command | Time | What it proves |
|---|---|---|---|
| After every change to `gaugamela-poc/index.html` | `node tests/t1.mjs 1.1` | about 10 s | Classic battles are identical to `classic.html` (seeded, six battles) |
| After changes near `frame`, `sendSnap`, `applySnap`, `replicaUpdate` | `node tests/t1.mjs 1.4 1.6` | about 15 s | Friends' pages still follow the host, and their battle report ends when the host's does (T1.6) |
| After any change in `site/` or to the game file | `node tests/build-check.mjs` | seconds | The site still builds and the content policy matches |

GitHub runs build-check and T1.1 on every push and pull request (`.github/workflows/checks.yml`, about half a minute); a red mark there is the same as a red standing check. Pull requests that touch `gaugamela-poc/index.html` or `site/` also run the browser suites (`.github/workflows/browser.yml`, also by hand): `e2e.mjs` in Chromium, Firefox and WebKit (perf in Chromium under xvfb) and `online.mjs` once per browser (`--browser=`). There `PERF_REPORT_ONLY=1` prints the targets that depend on the computer (T3.1 to T3.5 frames a second and milliseconds, T3.6 load times, T6.3 camera speed; in `online.mjs` T4.1, T4.2 jumps, T4.3, T4.4, T4.7 and how soon a pause shows, since one runner plays every page) as `miss`/`MISS` without failing; on Windows they stay strict. A red standing check blocks everything else. Fix the cause; never change `classic.html` or loosen the check.

## The suites, by the area you changed

| Area changed | Run | Time | Heavy? |
|---|---|---|---|
| Battle rules, combat, movement, computer | `npm test` (build-check + T1.1 to T1.5) | about 4 min, 14 threads | yes |
| Menu, HUD, input, storage, drawing | `node tests/e2e.mjs` (groups: solo, input, storage, touch, refresh, perf) | about 5 min | medium |
| Online play in the game file | `npm run test:online` (duel, team4, team6, ffa7, team8; `--fog`, `--flood`, `--net=`) | about 4 min | medium |
| Relay (`worker.js`) or stand-in (`room-shim.js`) | `npm run test:relay` (T2.1 to T2.9; shorten with `--minutes=` and `--rooms-minutes=`) | 25 min full | yes |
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

Status: the coverage report and the 70% gate are built by the issues in the milestone **M1 Test foundation and 70% coverage**. Until `npm run coverage` exists, rule 2 applies (add the tests the issue lists) and the figure is not yet measured. Once it exists, this section must give the command, the current figures and the date.
