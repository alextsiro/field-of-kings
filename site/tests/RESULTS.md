# Test results

Every run that counts is written here with its date, the build's version and the measured numbers. The newest run comes first within each test. Computer: AMD Ryzen 7 5700X (8 cores, 16 threads), Windows 11, Node 24.14.

## Automatic checks on GitHub (issue 1): `.github/workflows/checks.yml`, 13 Dec 2026

GitHub's Linux runner (ubuntu-latest = Ubuntu 26.04, Node 24.22.3). Steps: `npm ci` in `site/`, every line of the game file still ends in CRLF, `node tests/build-check.mjs`, `node tests/t1.mjs 1.1`. Both tests passed on Linux unchanged. Target: the whole job under 3 minutes.

| Run | Commit | Result | Job time |
|---|---|---|---|
| [push, actions v4](https://github.com/alextsiro/field-of-kings/actions/runs/49151016815) | 148bfba | green: CRLF 5,370 of 5,370 lines, build checks passed, T1.1 6/6 identical (10 s); warned that the v4 actions run on Node 20, so v5 is used since | 32 s (npm ci 12 s) |
| [push, actions v5](https://github.com/alextsiro/field-of-kings/actions/runs/49151149503) | 54835af | green, T1.1 6/6 (7 s) | 20 s |
| [push](https://github.com/alextsiro/field-of-kings/actions/runs/49151250646) and [pull request #34](https://github.com/alextsiro/field-of-kings/actions/runs/49151254183) | 3d4db0d | both green | 29 s, 41 s |
| [red trial](https://github.com/alextsiro/field-of-kings/actions/runs/49151388013), branch `issue-1-ci-red-trial` (never merged) | 04784cb | **red**, as intended: Companion Cavalry attack 2.6 to 2.7 without a guard; T1.1 4/6 identical, FAIL (macedon v persia: 157.8 s instead of 140.9; vikings v macedon: 132.9 s instead of 128.7) | 21 s |

The same trial in the cloud session (Linux, 4 cores) also failed T1.1 with the same two battles different.

## Browser suites on GitHub's Linux runner (issue 2): `.github/workflows/browser.yml`, 13 Dec 2026

GitHub's Linux runner (ubuntu-latest, 4 cores, no graphics card), Node 24, Playwright 1.65.2: **Chromium 159.0.8154.6, Firefox 159.0, WebKit 27.2**, installed in the workflow by `npx playwright install --with-deps`. Jobs: `e2e` (`xvfb-run -a node tests/e2e.mjs`, all groups, perf in Playwright's Chromium in a window on a virtual 2560 × 1440 screen) and `online` once per browser (`node tests/online.mjs --browser=…`), both with `PERF_REPORT_ONLY=1`. First run: [49157605319](https://github.com/alextsiro/field-of-kings/actions/runs/49157605319), commit 41fa086, before the online timing targets were made report-only. Second run (pull request #41): [49159205714](https://github.com/alextsiro/field-of-kings/actions/runs/49159205714), e2e green (all passed, T6.3 camera 649 / 646 / 654, 2 speed targets reported). Third run: [49159718083](https://github.com/alextsiro/field-of-kings/actions/runs/49159718083), commit 9525c5e: **online Chromium green, online Firefox green**, e2e red on one check (T3.2 below), online WebKit red (team8 below). Fourth run: [49161316249](https://github.com/alextsiro/field-of-kings/actions/runs/49161316249), commit 47e701c: **e2e green** (all passed in the three browsers, 1 speed target reported; T6.3 camera 643 / 646 / 651; T3.2 drawing 4.1 ms, no switch needed), **online Chromium green and online Firefox green** (5 timing targets reported each), online WebKit red again on ffa7 (0 of 7 pages at the end screen).

**First Firefox results (T6.1 to T6.4): everything passes.** Firefox has never run on the owner's computer (Smart App Control); here it starts and plays like the others.

| | Test | Chromium | Firefox | WebKit | Target |
|---|---|---|---|---|---|
| T6.1 | Every mode from the menu to the end screen and back, the computer playing every army | Classic 139 s, Team 183 s, Friends vs computer 108 s, All against all 310 s, lesson 93 s (all six steps); no errors | Classic 133 s, Team 353 s, Friends vs computer 115 s, All against all 297 s, lesson 87 s; no errors | Classic 137 s, Team 348 s, Friends vs computer 106 s, All against all 294 s, lesson 95 s; no errors | all complete, no script errors |
| T6.2 | Right-click, right-drag, wheel, Ctrl + wheel, Space, Alt-click, Shift + 1 / 1, double-click | all 9 pass | all 9 pass | all 9 pass | each does its job; the browser does nothing of its own |
| T6.4 | Storage allowed, blocked, full | all pass | all pass | all pass | kept when allowed; defaults and no errors otherwise |
| T6.5 | Touch-only phone, 375 × 812 | notice, image, tap does nothing | (Firefox cannot pretend to be a phone) | the same | the notice |
| T6.3 | Frame timer at 30, 60, 144 a second (Chromium) | battle at 1.005 / 1.001 / 1.000 of real time (pass); **camera 626 / 617 / 698 map units a second, 13% apart** (target within 10%; reported only) | | | same battle and camera speed |

T3 in Playwright's Chromium under xvfb (software drawing, a shared runner): T3.1 57.6 / 58.5 frames a second, battle + drawing 2.2 / 2.0 ms, slowest 1% 29.9 / 30 a second (target 30: missed by 0.1, reported only); T3.5 fog 0.0 ms, minimap 0.3 ms; T3.2 4× slower 22.5 frames a second (reported only), drawing 4.3 ms so no switch to dots needed (pass); T3.3 2560 × 1440 at ratio 2 14.5 frames a second (reported only: no graphics card); T3.4 60 / 60.1 frames a second, no panels overlap; T3.6 menu usable after 0.7 s / 1.2 s, **140 KB with both fonts** (pass, target 150).

**Which targets are reported without failing in CI, and why** (`PERF_REPORT_ONLY=1`, ignored on Windows, where they stay strict): they measure the computer the test runs on, and the runner is a shared 4-core machine without a graphics card that in `online.mjs` also runs every player's page at once (up to eight).
- `e2e.mjs`: T3.1 to T3.5 frames a second and milliseconds, T3.6 load times, T6.3 camera speed (frames from a replaced timer arrive late and unevenly on a loaded machine). Still failing the run: T6.3 battle speed, T3.2 switch to dots, T3.4 panel overlaps, T3.6 bytes, every T6 check.
- `online.mjs`: T4.1, T4.2 jumps over 3 times top speed, T4.3, T4.4, T4.7 and "every page shows the pause within 500 ms". Still failing the run: T4.2 moves backwards, every outcome (seating, start, end screen, winner, report, names, lobby, pause and resume, presence size) and script errors.

`online.mjs` in the first run, all three browsers on the good line: every outcome passed in Chromium and Firefox; the failures were timing targets only (Chromium: T4.2 jumps of 3.6-4.7 times top speed once or twice per game, T4.3 95th percentile 250-984 ms against 250; Firefox: T4.2 3.1 once, T4.3 283-284 ms, T4.4 245-521 ms against 240, the pause shown after 549 ms against 500). WebKit was slower throughout (T4.3 up to 653 ms, T4.4 up to 814 ms, the pause shown after 1,004 ms) and, in `ffa7`, **the battle had not reached its end screen on any of the 7 pages** in the time allowed (winner still open after 89 s of battle), so its battle report was empty: a finding, below.

Locally in the cloud session (Linux, 4 shared cores, four other builders' browser tests at the same time): `e2e.mjs solo input storage touch refresh --browsers=chromium` all pass except T6.3 camera 589 / 702 / 681 (same finding); `xvfb-run -a node tests/e2e.mjs perf` (Chromium 158 under xvfb) all non-speed checks pass, 7 speed targets missed under the load (T3.1 42.7 / 22.2 frames a second); `online.mjs` (Chromium) every outcome passes, timing targets missed (T4.3 95th percentile 350-1,311 ms) under the load. Firefox and WebKit are not installed in that session; they ran only on GitHub.

Third run, `online.mjs` (`PERF_REPORT_ONLY=1`): Chromium all checks passed, 7 timing targets reported (T4.2 one jump of 3.6-6.6 times top speed in team4, team6, ffa7, team8; T4.3 95th percentile 251-450 ms against 250); Firefox all checks passed, 6 timing targets reported (T4.3 250-416 ms, T4.4 289 ms against 240 in team8); WebKit: duel, team4 (with the pause), team6 and ffa7 passed every outcome (11 timing targets reported: T4.3 400-718 ms, T4.4 344-1,220 ms, the pause shown after up to 952 ms), team8 failed (below). e2e: every T6 check passed in all three browsers; one T3.2 check failed (below).

Findings (not fixed here; each needs its own issue):
- **WebKit, `online.mjs team8`** (third run): after one team conceded, **no page of the eight reached the end screen within 30 s** (battle at 88 s, winner still open), then the rematch click timed out and the script stopped with an uncaught error (the test does not return after that failure). Same as ffa7 in the first run. Probably eight window-less WebKit pages on 4 cores running too slowly, but unconfirmed.
- **T3.2 switch to dots on the runner** (third run, Chromium under xvfb, processor slowed 4 times): drawing averaged 36.5 ms a frame but soldiers did not switch to dots (`dotZoom` still 0.8). Decided and fixed in issue 47, below: the test was wrong, not the game.
- **WebKit, `online.mjs ffa7`**: seven pages in one WebKit on the runner did not reach the end screen in time; the timing numbers suggest WebKit's window-less pages run slowly together, not a game fault, but it is unconfirmed.
- **T6.3 camera speed** differs by up to 18% between the 30, 60 and 144 a second timers in two of three GitHub runs (626 / 617 / 698; 592 / 603 / 698) and locally (589 / 702 / 681), but was within 1% in the second run (649 / 646 / 654); Windows had 676 / 672 / 710. Probably late timer frames on a loaded machine; reported only in CI.

### Later runs of the whole browser workflow, 14 Dec 2026

| Run | Head | e2e (three browsers) | online chromium | online firefox | online webkit |
|---|---|---|---|---|---|
| [49193537305](https://github.com/alextsiro/field-of-kings/actions/runs/49193537305), pull request #65 (issue 61) | 59d8dd1 | green, 5 min 26 s | green, 12 min 18 s | green, 12 min 44 s | green, 19 min 48 s |
| [49196409085](https://github.com/alextsiro/field-of-kings/actions/runs/49196409085), pull request #41 after `main` (#62, #63, #64) was merged in | 2d155ca | green, 5 min 39 s | green, 12 min 3 s | green, 13 min 35 s | **red**, 19 min 16 s: `ffa7` and `team8` "the rematch starts on all pages (round 2)", `takeback` "friend 3 sees an open place", then a Playwright timeout, so `watch`, `allyping` and `clock` did not run (issue 68) |
| [49203054341](https://github.com/alextsiro/field-of-kings/actions/runs/49203054341), pull request #69 (issue 68: `--wait=K`, each game on its own), attempt 1 | 585f3ab | green, 4 min 47 s | green, 12 min 25 s | green, 12 min 49 s | green, 20 min 7 s (147 PASS, 0 FAIL) |
| [49203054341](https://github.com/alextsiro/field-of-kings/actions/runs/49203054341), attempt 2 | 585f3ab | green | green | green | green, 20 min 16 s (149 PASS, 0 FAIL) |
| [49207977675](https://github.com/alextsiro/field-of-kings/actions/runs/49207977675), pull request #69 after `main` (#70, issue 48) was merged in | f888f29 | green, 5 min 20 s | green, 12 min 39 s | green, 13 min 27 s | **red**, 24 min 18 s: 2 of 144 checks. `team4` "another friend resumes with the button" (every page went on after 2.8-3.3 s, then 0 unit moves seen in the fixed 3 s watch at 2.6-3.2 frames a second; the check before it passed). `team8`: "page.evaluate: Target page, context or browser has been closed" 92 s after the rematch started on all 8 pages, before the names check; the log did not say which page or why (job 151380754057) |
| [49216468997](https://github.com/alextsiro/field-of-kings/actions/runs/49216468997) | 17ce93a (team4's watch after a resume waits for a move, up to 3 s x `WAIT_K`; `LOST` lines and the place a game stopped) | cancelled | cancelled | cancelled | cancelled a few minutes in by the next push (the workflow cancels a branch's run in progress) |
| [49216598945](https://github.com/alextsiro/field-of-kings/actions/runs/49216598945) | 46d60a1 (CLAUDE.md) | cancelled | cancelled | cancelled | cancelled by the next push |
| [49216962954](https://github.com/alextsiro/field-of-kings/actions/runs/49216962954), attempts 1 and 2 | 8c0a8c2 (no `LOST` line when the test closes the browser) | not started | not started | not started | **not started**: "The job was not started because recent account payments have failed or your spending limit needs to be increased" (GitHub billing, 14 Dec 2026 from about 05:06 UTC; the Checks workflow too). No WebKit evidence for issue 68's changes yet |

Issue 68 on 8c0a8c2, locally (Linux cloud session, 4 shared cores, Chromium headless shell 1243 linked in for 1255, no `PERF_REPORT_ONLY`): `build-check.mjs` passed, `t1.mjs 1.1` 6 of 6 identical (24 s); `online.mjs team4 team8` on 17ce93a: every outcome passed (team4's resume: pages went on after 301-542 ms, 85 unit moves seen in the 3 s watch, 0 jumps, 0 backwards; team8 through the rematch, names, lobby and a new battle on the river), 4 timing targets missed under the load (T4.2 jumps of 3.9 and 5.4 times top speed, T4.3 95th percentile 250 and 670 ms), and a spurious `LOST the browser disconnected` at the test's own close, fixed in 8c0a8c2; `online.mjs duel` on 8c0a8c2: all passed, no `LOST` line. WebKit is not installed here.

Issue 61's fix (the host stopped counting losses after the end) made T4.6 agree on every page in all three browsers on 59d8dd1. Every game of `online.mjs` now runs in each browser job (`takeback`, `watch`, `allyping` and `clock` were added on `main` after the first runs).

### T3.2 switch to dots: the test follows the game's rule (issue 47, 13 Dec 2026)

**Decision: the game is right, the test was wrong.** The game switches soldiers to dots when its running average of drawing time (`renderAvg`: 0.9 of the old value plus 0.1 of each frame's drawing) has stayed over 16 ms for more than 1.5 s of frame time without a break (each frame counting at most 0.05 s). The old check compared the "drawing" number of `measureFrames`, which is `__stats.renderMs`: the mean of only the **last second** before the reading, and it read `dotZoom` from `__stats`, which is also refreshed only once a second. A mean over 16 ms in one second says neither that drawing stayed slow for 1.5 s nor that it was slow on most frames: on a shared runner most frames draw in a few milliseconds and a few stall for hundreds (the 99% of battle + drawing was 257-479 ms locally at 4 times slower against a mean of 31-81 ms). Dots make every frame's drawing cheaper; they do nothing for a stall of the machine, so switching then would only make the battle look worse. Changing the game to switch on such a mean would change what players see on ordinary computers for the sake of a test, so the game is unchanged.

**The new check (a tightening, not a loosening).** For each slowed stretch the test wraps the game's `statFrame()` from outside (in `e2e.mjs`, never in the game file) and records every frame's drawing time and interval exactly as the game measured them, and the `dotZoom` in force. It then replays the rule by itself and requires the switch **on the very frame the rule calls for one** (dots 0.4 higher on the next frame) and no change on any other frame. Before, a run with drawing under 16 ms passed whatever the game did; now every frame is checked, at 4 times **and** 6 times slower (6 was not checked before). A third step makes the switch happen on every computer: `render()` is wrapped from the test to wait 20 ms more each frame for 3 s (processor not slowed), and the soldiers must switch to dots within those 3 s, so the check can never pass only because the runner happened to draw quickly.

| Run (local, Linux cloud session, Chromium 158 under xvfb, 4 shared cores) | 4 times slower | 6 times slower | drawing slowed by 20 ms a frame | Result |
|---|---|---|---|---|
| Game as it is | 60 frames, 1 switch due and made (dots below 0.8 -> 1.2) | 78 frames, last second's drawing mean **16.58 ms** but the running average over 16 ms for at most 0.85 s: no switch due, none made (the old check would have failed here) | 50 frames, 1 switch due and made | **pass** |
| Switch disabled (`dotZoom += 0.4` changed to `+= 0` in a scratch copy of the project outside the repository; the game file in the repository untouched) | **FAIL**: 2 switches due over 102 frames, none made | pass (no switch due) | **FAIL**: 1 due over 71 frames, none made; **FAIL**: still 0.8 after 3 s | **3 checks failed** |

On GitHub (Chromium 159 under xvfb, `PERF_REPORT_ONLY=1`; the switch checks are not speed targets and always fail the run), commit 9d80da3, pull request #58: **T3.2 passed in five consecutive e2e jobs out of five**, and every other e2e check passed too.

| e2e job (run, attempt) | 4 times slower | 6 times slower | drawing slowed by 20 ms | e2e |
|---|---|---|---|---|
| [49176731725](https://github.com/alextsiro/field-of-kings/actions/runs/49176731725), 1 | 230 frames, 1 switch due and made | 158 frames, 1 due and made | 106 frames, 1 due and made | all passed |
| [49176752301](https://github.com/alextsiro/field-of-kings/actions/runs/49176752301) (by hand), 1 | 172 frames, average over 16 ms for at most 0.6 s, none due | 116 frames, at most 0.8 s, none due | 95 frames, 1 due and made | all passed |
| 49176731725, 2 | 256 frames, none due (at most 0.8 s) | 156 frames, none due | 110 frames, 2 due and made (0.8 -> 1.6) | all passed |
| 49176731725, 3 | 198 frames, none due (0.83 s) | 134 frames, none due | 100 frames, 1 due and made | all passed |
| 49176752301, 2 | 201 frames, none due (0.73 s) | 164 frames, 1 due and made | 102 frames, 1 due and made | all passed |

The forced step switched in all five, so the switch was really exercised in every run; at 4 and 6 times slower the runner's drawing was sometimes slow enough for the rule and sometimes not, and the game matched the replayed rule on every frame either way. Not part of this issue: online WebKit failed in every run (#46), and online Firefox failed once (run 49176752301: team4, one jump of 3.19 times top speed after a resume, the game is unchanged here).

## Seeded scenarios (issue 5): `npm run test:scenarios`, 13 Dec 2026

Linux cloud session (4 shared cores, Node 22.23), game file unchanged (as at 598ce19). 15 seeded computer-only battles on 3 worker threads, compared with `tests/scenarios.json`. Runs in a row: 31 s, 43 s, 29 s (inside the coverage run), and 46 s with `--workers=1`: all 15 passed every time with identical results. A deliberately altered stored hash made the run fail (exit 1, the field named with both values). Windows not checked (no Windows machine in this session).

| Battle | Winner | Length | Reached |
|---|---|---|---|
| Classic, plain, objectives, Macedon v Persia, flank march | team 1 | 171.3 s | objectives, flank march arrived |
| Classic, river, objectives, Persia v Sparta at General, veterans + stakes | team 1 | 134.6 s | objectives, veterans, stakes |
| Classic, hills, objectives, India v Qin at Captain, forward camp, abilities | team 0 | 115.1 s | objectives, 1 ability, 7 rallies, forward camp |
| Classic, plain, limited arrows, Persia v Athens | team 0 | 208.1 s | 7 missile units out of arrows |
| 2 v 2 plain, abilities | team 0 | 311.4 s | 4 abilities, 1 rally |
| 3 v 3 river, abilities + limited arrows | team 1 | 323.6 s | 11 units out of arrows |
| 2 v 2 hills, fog | team 1 | 255.2 s | fog seen, fog lifted at 3:00 |
| 2 v 2 river, all four stratagems | team 1 | 265.2 s | flank march in, stakes broke a charge, veterans, forward camp |
| 2 v 2 plain, army 0 concedes at 60 s | team 1 | 125.7 s | concession |
| Friends vs computer, Captain, hills, objectives | team 0 | 139.6 s | objectives |
| Friends vs computer, General, plain | team 1 | 119.2 s | |
| All against all, 4, Crossroads | army 3 | 269.8 s | 2 armies out |
| All against all, 7, Crossroads, fog | army 5 | 498.8 s | fog lifted, 5 armies out |
| All against all, 6, Crossroads, Fast flood | army 0 | 413.4 s | 721 men drowned |
| 1 v 1 plain, Fast flood, two idle armies on the last dry ground | team 0 | 480.0 s, the flood | 2,082 men drowned, ended by the waters |

Finding: in 14 seeded computer battles with the Fast flood (all against all of 6, 7 and 8 armies, 4 v 4, with and without objectives and fog) none lasted to 8:00, so a battle the waters close needs idle armies. One trial (all against all of 6 at Fast, seed 302, not kept) had a Persian chariot that was not routing drive off the north edge to y = -127 at 44-47 s and come back: the "no unit leaves the field" check caught it. Not fixed here (outside this issue).

Coverage, `npm run coverage -- --quick`, same session, before (the scenarios suite left out) and after: game script 80.8% to 83.9% (3,226 to 3,348 of 3,991 lines), overall 79.4% to 82.1%; stand-in 96.4% and build 97.4% unchanged. Lines of the cover list reached only by the scenarios: `flankArrive`, `applyStratagem` veterans and stakes, the stakes breaking a charge, `floodDrown`, `updateObjectives`, `updateSight`. Both runs: e2e failed only T6.3 camera speed (the known busy-machine timing check).

## The clock rule (issue 20, D5), 14 Dec 2026

Linux cloud session (4 shared cores), branch `issue-20-clock-rule` from a7defe1. `npm run test:scenarios` on 3 worker threads: all 36 passed (75 s; 80 s for the `--update` run). The 15 stored battles came out identical (winner, length, losses, position hash, counters); 21 were added. `ffa-clock-01` to `-20` (all against all of 3 to 6 armies on Crossroads, objectives off, 8-minute clock, fog in 7 of them): every one ended by 8:00, 19 by a rout between 3:04 and 7:01 and `ffa-clock-16` (six armies) by the clock at 8:00. `ffa-6-idle-army`: the Athenians give no orders; the others came for them and they broke, the Persians won at 5:22. In probes with seeds 401-406 (six armies) and 401-404 (eight armies) the waiting army never lasted to the clock. The rule itself (an untouched army with every man against one that fought) is checked in `unit-game.mjs`'s `clock` group: 49 checks passed (44 before). `node tests/t1.mjs 1.1`: 6 of 6 identical. `build-check.mjs` passed, `unit-build.mjs` 53 passed. e2e `storage` in Chromium (headless shell 1243 through `PLAYWRIGHT_BROWSERS_PATH`, the installed Playwright wants 1255): 3 of 3 passed; Firefox and WebKit are not installed here. After merging main with issues 55 and 22 (14 Dec 2026): `npm run test:scenarios` all 40 passed (70 s), the 19 stored results of main (with `ffa-6-crossroads-fast-flood-edge` and the three ping battles) and these 21 all identical, nothing rewritten; T1.1 6 of 6 identical, `test:unit` 49 passed, build checks passed.

Review round 1 (14 Dec 2026). `online.mjs` now switches objectives off in every game it hosts (or on with `--obj`), as before issue 20 made them the new modes' default. `online.mjs team4`, one run at a time on the same machine:
- PR, objectives off: at load average 10 (other builders' runs), FAIL T4.2 (one move 26.4 times top speed) and T4.3 (95 in 100 at 336 ms), 2,411 friend frames.
- main's game right after, at load 5: T4.3 150 ms, 4,805 frames, all passed.
- PR again at load 4.6: T4.3 150 ms, 4,807 frames, all passed.
- PR `--obj` at load 3.8: T4.3 150 ms, 4,825 frames, all passed (largest presence 2,473 bytes, 2,423 with objectives off).

So the half frame rate was the machine's load, not the change. Nothing the change adds runs per frame: the HUD, the only place `clockOn()` is drawn, updates every 0.15 s.

New `online.mjs clock` (2 v 2 of four people, objectives off, 8-minute clock, the host's time moved to 7:58 after five men of the second team fall): all 6 checks passed. Every page ended by the clock with winner team 0, men lost [0,0,5,0] and "Battle time 8:00". Victory on both pages of team 0 and Defeat on both of team 1, each with its "Time is up: ..." line. `online.mjs duel` passed (T4.3 183 ms), with `joinGame` now switching the menu to Classic.

## Build tests (issue 8): `node tests/unit-build.mjs`, 13 Dec 2026

Linux cloud session (Node 22.23). 53 of 53 checks passed in under a second: 23 refusals of altered copies of the game file written to a temporary folder (doctype, doctype in capitals, `<html>` with and without attributes, `<head>`, `<HEAD>`, `<body>` with and without attributes, a second `<script>` at the end, a second `<script src>` before the game, `<SCRIPT>` in capitals, each test word `mock`, `srcdoc`, `harness`, `__test`, `_mp-test` and two in other cases, a test word in the page HTML, no `</style>`, an unexpected tag before the style, no title, no description, the script before the style), each with the right message and no output written; an unaltered copy accepted; normal and `--test` builds into temporary folders: four inline scripts, each one's sha256 after CRLF to LF in `script-src` in page order and nothing else there, the CRLF game script not allowed by its raw hash, an LF copy giving the same policy; the normal stand-in is `room-shim.js` minus its 3 `/*TT3*/` blocks, the `--test` one keeps them byte for byte and is the only difference; `window.__BUILD` in a throwaway git repository with a copy of the build: `0.1.0+<commit>` clean, `-changed` after a change to the game file, `wrapper/head.js`, `wrapper/wrapper.css`, a new wrapper file and `room-shim.js`, no `-changed` for an unrelated file, `0.1.0` alone without git. Two deliberate breaks were caught (hash taken on raw bytes: 4 checks failed; TT3 not cut: the build refused). Coverage of `site/build.mjs` from this test alone: 114 of 117 lines (97.4%); the three left are the command-line lines at the end (they run in the copies, which coverage does not count). `npm run coverage -- --quick`: build 97.4% (114 / 117, 4 Node reports); build-check passed, T1.1 6/6.

## T8 The real site

### T8.1 Smoke run against the deployed site: `npm run test:live`, 3 Dec 2026, version 0.1.0+e872223

https://field-of-kings.fieldofkings.workers.dev, run from this computer right after the first deploy. All passed.

| Check | Result |
|---|---|
| Page | HTTP 200, 341,428 bytes in 173 ms; content policy by script hash; no framing (`X-Frame-Options: DENY`, `frame-ancestors 'none'`) |
| Files | favicon, preview image, fonts.css and both fonts: HTTP 200, sizes as built |
| Relay and another site's page | refused (no hello, connection closed) |
| The page in window-less Chromium | Host and Join shown; note "Online play: host a game and send your friends the link."; a solo Classic battle ran 5.0 s of battle in 5 s; no script errors |
| Two scripted players in one room | met; 1,000 messages (500 there and back) in 24 s, none lost, both connections still open |
| Round trip to the relay (ping, answered without waking the room) | 31 ms median, 16 best, 36 worst |
| A message to the other player and the answer back (through the room twice) | 47 ms median, 61 for 95 in 100, 77 worst |

**Second deploy, 3 Dec 2026, version 0.1.0+391076c (sound added):** all passed again; page 366,510 bytes in 289 ms; relay round trip 47 ms median (46 best, 63 worst); 1,000 messages in 39 s, none lost, there and back 79 ms median, 81 for 95 in 100, 299 worst.

**Third deploy, 3 Dec 2026, version 0.1.0+853278f (elephant sounds):** all passed; page 368,857 bytes in 1,079 ms (first fetch after the deploy); the solo battle ran 4.2 s of battle in 5 s; relay round trip 29 ms median; 1,000 messages in 23 s, none lost, there and back 45 ms median, 74 worst.

**Fourth deploy, 4 Dec 2026, version 0.1.0+aef7522 (fog of war fixes):** all passed; page 376,031 bytes in 302 ms; the solo battle 4.1 s of battle in 5 s; relay round trip 28 ms median; 1,000 messages in 22 s, none lost, there and back 43 ms median, 61 worst.

**Fifth deploy, 4 Dec 2026, version 0.1.0+5df1a2a (fog lifts at 3:00; a beaten player sees the whole field):** all passed; page 376,891 bytes in 234 ms; solo battle 5.0 s in 5 s; relay round trip 29 ms median; 1,000 messages in 22 s, none lost, there and back 44 ms median, 60 worst.

**Sixth deploy, 4 Dec 2026, version 0.1.0+f8b794f (the flood):** all passed; page 383,772 bytes in 353 ms; solo battle 5.0 s in 5 s; relay round trip 28 ms median; 1,000 messages in 22 s, none lost, there and back 42 ms median, 59 worst.

**Seventh deploy, 4 Dec 2026, version 0.1.0+7126379 (earlier flood, Party mode, players' names, back to the lobby):** all passed; page 389,162 bytes in 291 ms; solo battle 5.0 s in 5 s; relay round trip 28 ms median; 1,000 messages in 23 s, none lost, there and back 42 ms median, 61 worst.

T8.2 (two computers on different networks), T8.3 (friends, one far away) and T8.4 (the day after: requests on Cloudflare's dashboard) need people and are still to do.

## Coverage: `npm run coverage -- --quick` (issue 3)

### Baseline, 13 Dec 2026, commit 0b99101 (main) plus the coverage report's test changes (game file unchanged)

Run in a Linux cloud session (Intel Xeon, 4 cores shared with four other builders running browser tests, Node 22.23.5, Playwright 1.65.2 with its window-less Chromium 1243 linked in for the expected 1255), not on the owner's computer. Quick form, twice: 3 min 42 s and 3 min 52 s of suites.

| Part | Lines with code | Run 1 | Run 2 |
|---|---|---|---|
| Game script | 3,950 | 3,153 (79.8%) | 3,170 (80.3%) |
| Relay | 136 | 0 (0.0%) | 0 (0.0%) |
| Stand-in | 168 | 162 (96.4%) | 162 (96.4%) |
| Build | 117 | 114 (97.4%) | 114 (97.4%) |
| Overall | 4,371 | 3,429 (78.4%) | 3,446 (78.8%) |

Reports joined in both runs (Node / browser pages): game 3 / 11, stand-in 2 / 11, build 3 / 0. The two runs differ by 0.5 points (game) and 0.4 (overall): battles in the browser suites are not seeded, so a few rarely reached lines come and go.

Why the first figures (75% game, 74% overall, game 3 / 9 browser reports against the stand-in's 11) were wrong: the online duel's two pages ran another checkout's game. `tests/lib/relay.mjs` started `wrangler dev` on port 8795 while another builder's relay already held it, and took the first page that answered as its own; the pages then ran that checkout's game, whose text did not match this one, so their game coverage was dropped (the stand-in, identical in both, still counted). Reproduced once more on this branch before the fix (game 3 / 9, 75.5%). Fixed in `startRelay`: it takes the next free port when the one asked for is held, and waits until the page served is this checkout's `dist/index.html`; `coverage.mjs` now warns when the game's and the stand-in's browser counts differ.

Suites inside the runs: build-check, T1.1/T1.4/T1.5 and the short T2 checks passed both times. The e2e run failed one check both times: T6.3 "camera speed the same at every rate" (607 / 694 / 697 and 602 / 597 / 694 map units a second; the 144-a-second screen gets only about 70 frames a second on the shared cores). It fails the same way without coverage (`node tests/e2e.mjs refresh --browsers=chromium`: 564 / 682 / 674), so it is the busy machine, not the change. The online duel passed both times; in four earlier runs on this branch (before the last merges of `main`, same test code) it failed T4.2 once (largest move between frames 3.9 times top speed, one move over 3 times in 1,790 frames) and T4.3 once (friend's news 442 ms behind for 95 in 100, target 250). Both are timing checks that coverage and the shared cores slow; T4.2 passed without coverage earlier the same day.

Ten largest gaps in the game script (run 2; run 1 had `render` at 52): `render` 49 of 236 lines, `drawFigure` 39 of 113, `drawObjectives` 34 of 36, `giveOrder` 32 of 32 (never ran), `onPeersN` 27 of 66, `updateObjectives` 25 of 25 (never ran), `updateSight` 23 of 23 (never ran), `makeObjectives` 19 of 19 (never ran), `drawFlood` 16 of 16 (never ran), `updateFog` 16 of 28.

The full form (`npm run coverage`) was not run here: it takes over 30 minutes and the cores were shared.

## Unit tests of the game's pure helpers: `npm run test:unit` (issue 4), 13 Dec 2026, branch issue-4-pure-helpers on 03997e3

`tests/unit-game.mjs` loads the game's script through `lib/load.mjs` and checks exact results: 44 checks in six groups (rules 6, armies 9, specs 12, field 9, names 3, lineups 5), each with many assertions (for example every one of the 1,728 rule combinations packed and cleaned back, every nation at 1 v 1 to 4 v 4 and all against all of 3 to 8). All pass in 0.6-0.9 s (Linux cloud session, Node 22). Game file unchanged.

Deliberate faults, tried locally and not committed: `validateSpec` without its budget trim turns 2 checks red (over budget, over cap); `validateSpec` without the unit cap turns 1 red ("sparta 4: 19 !== 17").

Coverage, quick form, same machine and session (4 shared cores, other builders running), before and after adding the unit suite:

| Part | Before | After |
|---|---|---|
| Game script (3,991 lines with code) | 3,179 (79.7%) | 3,216 (80.6%) |
| Relay | 0 (0.0%) | 0 (0.0%) |
| Stand-in | 162 (96.4%) | 162 (96.4%) |
| Build | 114 (97.4%) | 114 (97.4%) |
| Overall (4,412) | 3,455 (78.3%) | 3,492 (79.1%) |

The functions the issue lists (36 counted, 246 lines with code) are covered in full after (203 of 246 before: `moveSpec`, `dryR`, `dryPoint`, `setLobbySize`, `syncBots`, `fitZone` never ran, and the custom-position and stratagem branches of `validateSpec`). Timing checks failed in the browser suites of these runs, as in the baseline: the online duel's T4.3 (before) and T4.2 (after, 3.4 times top speed once in 2,035 frames), and T6.3 camera speed (after: 588 / 684 / 695).

Finding (not changed here, out of scope): with eight armies of the Macedonians, or eight of the Vikings, `assignPals` finds no spare tint left for the eighth (each of the eight tints clashes with the nation's colours or an earlier army's; for the Macedonians the teal and the light blue are too close to their blue), falls back to `TINTS[0]` (teal) and the eighth army clashes with the first. The test states this exact behaviour, so a fix will show up there.

### Relay and stand-in unit tests (issue 7), 13 Dec 2026, branch issue-7-relay-unit-tests on 03997e3

`npm run test:relay-unit` (`tests/unit-relay.mjs`, new): 114 checks, all passed (121 after review round 1: every limit pinned; the relay's 10 s grace and 15 s silence and the stand-in's 15 s silence and 8 KB receipt at their edges, each shown to fail when its number moves: window 33,000, relay grace 11,000 and silence 16,000, stand-in silence 16,000, receipt at 8,000), 0.1-0.2 s (Linux cloud session, Node 22.23.5). The relay (`worker.js`) and the stand-in (`room-shim.js`) run in plain Node on a fake clock; see `CLAUDE.md`, Website, Tests. To be sure the checks bite, ten single changes were each tried on a copy of the two files: the relay's 12 connections to 13, the burst 60 to 70, the 32 KB window to 64 KB, the 10 s grace to 1 s, the presence limit 4,096 to 5,000, `PRETEND_FULL`'s 4002 to 4001; the stand-in's 10 s grace to 20 s, 4002 read as 'full', `undefined` sent as is, and the receipt every 16 KB instead of 8. Each turned 1 to 3 checks red.

`npm run test:relay -- --minutes=1 --rooms-minutes=1` (T2.1 to T2.9 against `wrangler dev`, port 8794 as 8793 was held by another checkout): 35 checks, all passed, about 4 minutes. The real relay behaves as before (no change to `worker.js` or `room-shim.js`).

`npm run coverage -- --quick`, with the unit tests added to both forms: relay 136 of 136 lines (100.0%, was 0.0%), stand-in 168 of 168 (100.0%, was 96.4%), game script 3,165 of 3,991 (79.3%), build 114 of 117 (97.4%), overall 3,583 of 4,412 (81.2%, was 78.4-78.8%). The unit tests alone reach 100% of both files. Suites: build-check, relay unit, T1.1/T1.4, short T2 and the online duel passed; e2e failed only T6.3 "camera speed the same at every rate" (609 / 635 / 697; again alone without coverage: 616 / 694 / 698), the busy-machine failure recorded above, not this change.

## T1 The battle itself (Node, no browser): `npm test`

### T1.6 The battle report's length on a friend's page (issue 38), 13 Dec 2026: `node tests/t1.mjs 1.6`

A host and a friend in Node (1 v 1 team battle), the host's battle made to end at 49.99 s. Before the fix (game of `main`): FAIL, host's report 0:49, friend's 0:50 (the end time went in tenths, 500). After (end time in milliseconds, the host's own last sample rounded the same way): PASS, both 0:49, last sample 49.99 s on both pages, report text the same; host's largest presence 2,114 bytes. With the fix: T1.1 6 of 6 identical, T1.4 largest presence 3,874 bytes, T1.5 0 differences, build-check passed; `online.mjs team4` T4.6 passed (report identical on 4 pages); T4.2 and T4.3 failed in the same run and also on plain `main` in the same shared, busy cloud machine (main: T4.2 3.3 times top speed, T4.3 340 ms for 95 in 100), so they are load, not this change.

### T1.7 The end screen's battle time on a friend's page (issue 44), 13 Dec 2026: `node tests/t1.mjs 1.7`

T1.6's battle (a host and a friend in Node, 1 v 1), ended at 49.95, 49.99, 49.24 and 47.5 s; each page runs the game file's own `showEnd` 1.5 s (45 frames) after it saw the end, as its timer would. Before the fix (game of `main`, b641e33): FAIL in all four, end screens host / friend 0:50 / 0:50, 0:50 / 0:50, **0:49 / 0:50**, 0:48 / 0:48, while both reports said 0:49, 0:49, 0:49, 0:47 (the host's clock runs on at half speed after the end, +0.75 s at the end screen; the friend's is snapshot time in tenths). After (`showEnd` shows the report's last sample): PASS, both pages 0:49, 0:49, 0:49, 0:47, the same as the reports. With the fix, in a Linux cloud session (4 cores shared with other builders, load average 18): T1.1 6 of 6 identical, T1.4 largest presence 3,874 bytes and the pause passes, T1.5 0 differences, T1.6 passes (both 0:49); `build-check.mjs` and `unit-build.mjs` (53) passed; `npm run test:unit` 44 checks passed; `npm run test:scenarios` 15 of 15 passed (42 s, no stored result changed); `online.mjs team4` T4.6 passed (winner and losses, report identical on 4 pages, 318 characters), T4.1, T4.4, T4.7 passed; T4.3 (502 ms for 95 in 100) and the pause's 500 ms target (327-592 ms) failed, and failed worse on plain `main` in the same machine right after (T4.3 735 ms, pause 718-1,267 ms, T4.2 3.7 times top speed), so they are load, not this change.

### Run of 2 Dec 2026, game at commit e7d50e1 plus the `__stats` code (step 1.3): all passed, 253 s

| | Test | Result | Target |
|---|---|---|---|
| T1.1 | Classic matches `classic.html` | 6 of 6 battles identical (length, winner, losses, position hash) | identical |
| T1.2 | Frame rate (W6), 3 seeds | passes the changed target (below) | see below |
| T1.3 | One `update`, 72 units, 8 armies, large field (20,221 steps, 3 battles) | average 0.25 ms, 99 in 100 under 0.71 ms, worst 2.17 ms; at the peak of the fighting average 0.38 ms, worst 0.78 ms | average ≤ 4 ms, worst ≤ 10 ms |
| T1.4 | Every snapshot of a 72-unit battle of 263 s (2,003 parts) | largest presence 3,874 bytes, none refused; at most 2 parts a round; a unit's news renewed every 0.267 s | ≤ 4,096 bytes; a round within 0.3 s |
| T1.5 | A friend's page fed every snapshot | 0 differences from the host at the end; units at most 0.58 map units from their place | equal |

T1.2 averages in this run (30 battles per cell, ± standard error):

| Step | 2 v 2 length | 2 v 2 men lost | first team wins | 8 armies length | 8 armies men lost |
|---|---|---|---|---|---|
| 1/20 s | 244 s (±13) | 58% | 43% | 393 s (±11) | 67% |
| 1/30 s | 237 s (±13) | 56% | 53% | 411 s (±8) | 67% |
| 1/60 s | 215 s (±12) | 55% | 50% | 415 s (±11) | 68% |
| 1/144 s | 232 s (±13) | 56% | 40% | 378 s (±9) | 66% |

Largest gap between step sizes: 2 v 2 length 13%, losses 5%; all against all length 9%, losses 2% (limits 15% and 10%). With 3 seeds the averages are rougher than with 6 (below); the 2 v 2 length gap of 13% is close to its limit of 15% for that reason. Battle by battle: length within 10% in 1 of 20, losses within 10% in 12 of 20, same winner in 7 of 20; median spread of length 27%, of losses 8%. Yardstick for chance: 0 of 20, 11 of 20, 7 of 20; median spread 31% and 9%.

### Run of 2 Dec 2026, earlier chat (`--deep`, 6 seeds, 540 battles in 435 s)

| Step | 2 v 2 length | 2 v 2 men lost | first team wins | 8 armies length | 8 armies men lost |
|---|---|---|---|---|---|
| 1/20 s | 242 s (±9) | 57% | 37% | 417 s (±8) | 67% |
| 1/30 s | 230 s (±9) | 56% | 50% | 419 s (±7) | 67% |
| 1/60 s | 226 s (±10) | 56% | 50% | 420 s (±8) | 67% |
| 1/144 s | 233 s (±9) | 56% | 45% | 405 s (±8) | 66% |

(60 battles per cell.) Largest gap between step sizes: 2 v 2 length 7%, losses 2%; all against all length 4%, losses 1%. Battle by battle against the plan's first target: length within 10% in 1 of 20 (target 20), losses within 10% in 12 of 20 (target 20), same winner in 7 of 20 (target 17); median spread of length 27%, of losses 8%. Yardstick, the same battles four times at 1/60 s with different seeds: 0 of 20, 11 of 20, 7 of 20; median spread 31% and 9%. T1.1 6 of 6, T1.3 average 0.25 ms, worst 2.54 ms, T1.4 3,874 bytes, T1.5 0 differences: the same as above.

### Why the T1.2 target was changed (2 Dec 2026)

The plan asked for each battle, with the same seed, to come out within 10% in length and losses and with the same winner in 17 of 20 across the four step sizes. No step size can meet that: the same battle at **one** step size with another seed differs just as much (the yardstick above: 0 of 20 within 10% in length, 7 of 20 same winner). Battles are chaotic, and any change, a step size or a seed, sends them a different way. The question W6 asks is whether the step size changes battles **more than chance** does, and on average. New target, coded in `t1.mjs`: averages of length within 15% and men lost within 10% between the four step sizes, for both kinds of battle; battle by battle no worse than the yardstick (median length spread at most 1.5 times it, same winner in at most 4 battles fewer); every battle finishes. Result: W6 is not a weak point, and step 3.3 is not needed.

### Findings for later steps

- **W4, snapshot timer (for step 3.5).** The host's timer (`net.snapT -= real; if (net.snapT <= 0)`) is still a hair above zero after three frames at 30 frames a second, so it sends on every fourth frame: 7.5 snapshot parts a second, not 10. A unit's news still comes every 0.267 s, inside the 0.3 s target.
- **W6, one real dependence on the step (too small to show).** In `update`, overlapping units are pushed apart by `Math.min(-g, 30) * 0.25` per step, not per second, so at 144 steps a second they are pushed apart faster than at 20.
- **W3, baseline for step 3.4.** On a perfect connection a moving unit on a friend's page is drawn 5.5 map units behind where it is (median), 16.6 for 1 in 20, 33.4 at worst (4,167 samples).

## The overlay and `window.__stats` (step 1.3), 2 Dec 2026

Opened with `?debug=1` through `tests/serve.mjs` in the built-in browser (1024 × 768), Classic solo battle: the overlay showed 31-34 frames a second (the built-in browser's pane draws at about 30), battle 0.5-1.0 ms and drawing 0.7-1.2 ms a frame, 37 units, zoom 0.39, 0 errors, version `dev`. It sits at the left edge from 38% of the height down and covers neither the help, the minimap, the Concede button nor the unit panel (bottom left, above the order bar). `window.__stats` filled with the same numbers. A forced error was counted (`errors 1` and the message).

## Browser tests (step 1.10): `npm run test:e2e`, 2 Dec 2026, version 0.1.0+87bcebf

Playwright 1.65.2: Chromium 159 (window-less), WebKit 27.2; the speed tests (T3) in **Microsoft Edge 158** in real windows. The screen of this computer runs at about 175 frames a second.

**Firefox did not run.** Windows' Smart App Control is on and blocks Playwright's own Firefox build (not signed; `spawn UNKNOWN`, Code Integrity events in the Windows log). It also blocks Playwright's full Chromium (the one with a window); its window-less Chromium and its WebKit run. Turning Smart App Control off is the owner's choice and cannot be undone without resetting Windows; not recommended for this. Firefox stays untested on this computer; it runs on GitHub's Linux runner since 13 Dec 2026 (issue 2, above): T6.1 to T6.4 pass.

| | Test | Chromium | WebKit | Target |
|---|---|---|---|---|
| T6.1 | Every mode from the menu through muster and deploy to the end screen and back, the computer playing every army to the end | Classic 161 s, Team 390 s, Friends vs computer 96 s, All against all (4 armies) 231 s, lesson (all six steps) 90 s; battle report shown; no errors | Classic 126 s, Team 319 s, Friends vs computer 97 s, All against all 344 s, lesson 87 s; no errors | all complete, no script errors |
| T6.2 | Right-click (unit ordered 100 away, browser menu stopped), right-drag (3 units in a line 220 long facing the drag), wheel (zoom 1.20 to 0.84, page does not scroll), Ctrl + wheel (page zoom stopped, scale 1), Space (pause and resume, page does not scroll), Alt-click (no error), Shift + 1 / 1 (group of 2, selected), double-click (5 units of the clicked type) | all pass | all pass | each does its job; the browser does nothing of its own |
| T6.4 | Storage allowed (a nation chosen is kept after a reload), blocked (reading throws: defaults, no error), full (writing throws: no error) | all pass | all pass | kept when allowed; defaults and no errors otherwise |
| T6.5 | Touch-only phone, 375 × 812 | notice, preview image loaded, a tap on Play does nothing | the same | the notice, not a menu that cannot be used |
| T6.3 | Frame timer replaced by one at 30, 60, 144 a second (Chromium) | battle at 1.004 / 1.001 / 1.001 of real time; camera 676 / 672 / 710 map units a second | | same battle speed (with T1.2), same camera speed |

T3, an eight-army battle of 72 units (one nation, every army at its cap) on the large field, 45 s in, Edge:

| | Test | Result | Target |
|---|---|---|---|
| T3.1 | 1920 × 1080, starting zoom / zoomed fully in on the melee | 174 / 180 frames a second (the screen's rate); slowest 1% of frames 5.7 ms; battle + drawing 1.4 / 1.3 ms a frame (99%: 2.1 / 2.4); battle 0.4 ms, drawing 1.0-1.1 ms | 55 or more; slowest 1% no slower than 30 a second; 8 ms or less |
| T3.2 | Processor slowed 4 times / 6 times | 131 / 80 frames a second; battle + drawing 5.3 / 8.9 ms (drawing 3.9 / 7.0 ms); the battle runs at true speed (1.00) both times | 4×: 30 or more, see below; 6×: true speed |
| T3.3 | 2560 × 1440 at pixel ratio 2 | 180 frames a second; battle + drawing 2.5 ms | 45 or more |
| T3.4 | 1366 × 768 and 1024 × 768 | 180 frames a second both; battle + drawing 1.5 / 1.9 ms; no panels overlap (the all-against-all list, unit panel, order bar, help, minimap, Concede) | 55 or more; no overlaps |
| T3.5 | Fog of war on, minimap off | fog changes battle + drawing by -0.2 ms, the minimap by 0.0 ms (1.1 ms in all) | 2 ms or less each |
| T3.6 | Loading on a fast line / on 1.6 Mbit/s | menu usable after 1.4 / 1.8 s; 78 KB sent for the menu; **152 KB with both fonts** | 2 s / 5 s; 150 KB or less, fonts included: **missed by 2 KB** |

- **T3.2, soldiers switching to dots:** the target asked for it at 4 times slower. The game switches only when drawing takes over 16 ms a frame for 1.5 s; here drawing took 3.9 ms at 4× and 7.0 ms at 6×, so there was nothing to switch for. The test now requires the switch only when drawing is that slow (changed 2 Dec 2026, numbers above). The 6× run in solo play ran at true speed because frames stayed far under the 0.05 s cap; W2 is still a weak point for slower computers, fixed for hosts in step 3.2.
- **T3.6, 152 KB:** the menu itself is 78 KB (the page, brotli). The two fonts (74 KB) load only when a screen first shows text in them (muster screen, some panels), never on the menu, so a first visit to the menu sends 78 KB. Counting both fonts it is 2 KB over. Possible fixes, for the owner to choose: leave it (the menu loads in 1.4 s); or load only the weights of Inter in use as a static font (smaller than the variable file). Not changed.
- First run of the speed tests: three mistakes in the tests, not the game: frames counted only up to 600 (so 75-100 a second were reported), the dots check as above, and the full-width top bar compared as one box with the Concede button under it. Fixed and run again (numbers above).
- Not covered in Phase 1: Firefox (above); T3 in Chromium proper (Edge is Chromium with Microsoft's changes); a real screen of 30 or 144 Hz (T6.3 replaces the timer); team bars in T3.4 (the speed battle is all against all, which shows a list in their place).

### T7.2 Soak: `npm run test:soak`, 2-3 Dec 2026, version 0.1.0+87bcebf, Edge in a real window

A solo battle played to its end (187 s), then the end screen left open for 30 minutes, sampled every minute.

| Check | Result | Target |
|---|---|---|
| Memory | 3.76 MB after the first minute, 4.11 MB at the end (+9.3%); it moves between 3.8 and 4.1 MB the whole time, with no climb | under 10% growth: **passed** |
| Page nodes | 1,274 at the start and at the end (once 1,282) | steady: passed |
| Script errors | none | none: passed |
| Processor | **32.6% of one core on average** (29-35% most minutes; 44-52% in minutes 23-25, while other tests ran on this computer) | under 15%: **failed** |

- Why the processor: behind the end screen the game goes on drawing the field every frame at the screen's rate (about 175 a second on this computer's screen), and the battle keeps animating at half speed. On a 60 Hz screen that would be about a third as much. A fix would draw less often once the end screen is open (for example 15 frames a second, or only when the view changes); it touches `frame()` only for drawing, so Classic battles would not change. Not changed: for the owner to decide (it is a game change, which also reaches the artifact page on its next publish).

## Fonts (step 1.5), 2 Dec 2026

Downloaded with the owner's yes into an empty folder, checked, then copied to `site/static/fonts/`. Microsoft Defender: no threats. Both font files start with `wOF2` and match the sizes Google's server gave; one variable file per family covers all the weights the game asks for. Latin subset; the game's other characters (Greek letters on the field, drawn in Georgia; → ★ ✓) are not in these fonts' Google files either.

| File | From | Bytes | SHA-256 |
|---|---|---|---|
| `cinzel-latin.woff2` (600-700) | fonts.gstatic.com/s/cinzel/v26/8vIJ7ww63mVu7gt79mT7.woff2 | 25,904 | 09941fb1c169c38fd414536b37690057fc01b3117a5c63dd6571186540c8f370 |
| `inter-latin.woff2` (400-700) | fonts.gstatic.com/s/inter/v20/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2 | 48,256 | 3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62 |
| `OFL-Cinzel.txt` | raw.githubusercontent.com/google/fonts/main/ofl/cinzel/OFL.txt | 4,383 | f2b3029aba64c378bf0963b62945eee15e564fe4330b934c8f2eb058282b5e83 |
| `OFL-Inter.txt` | raw.githubusercontent.com/google/fonts/main/ofl/inter/OFL.txt | 4,377 | 5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57 |

**Trimmed, 3 Dec 2026 (for T3.6, owner's yes):** both files cut down with fontTools 4.69.1 (`pyftsubset`, from PyPI with the owner's yes; wheels checked against PyPI's SHA-256 and by Defender, installed in a separate environment outside the project) to the characters the game's files contain: U+0020-007E and · ± × – — ‘ ’ “ ” … − (unicode-range in `fonts.css` to match). Both stay variable fonts (weight axis kept) with kerning and ligatures. Neither licence names a Reserved Font Name, so a trimmed copy may keep its name; the OFL texts stay beside them. Cinzel 107 glyphs, 17,016 bytes, SHA-256 3c45d83088bed5762f6be4d77c7668b338026ce574658bf33663dc8edf1f9740; Inter 207 glyphs, 25,260 bytes, 46a676d5309963ac3c681c4f42f69f1b7c2d1d7b490b270b8695668ea339dad0. The originals above are in git history.

In the built page the fonts come from the site (`/fonts/...`), with no request to Google, under the content policy. The browser fetches each font only when text on screen first needs it: the main menu uses neither, the muster screen and some panels do.

## Sizes (for T3.6), 2 Dec 2026

`dist/index.html` 318,058 bytes, 78,437 with brotli (Cloudflare compresses text); fonts 25,904 + 48,256 (already compressed); favicon 235. First visit to the menu: about 79 KB; with both fonts, 153 KB, just over T3.6's 150 KB. Measured properly in 1.10. The preview image (`preview.jpg`, 84,927 bytes, 1200 × 630) loads only for link previews and on the phone notice (lazy), not on a computer.

## Site art (step 1.6), 2 Dec 2026

- `favicon.svg`: the game's own crown emblem (`EMBLEM.guard`) in the menu's gold on its card colour.
- `preview.jpg`: a frame of a real Classic battle (Macedonians against Persians on the plain, 30 s in, zoom 1.05), drawn by the game's own renderer at 1200 × 630, with the title in Cinzel and the tagline in Inter. Made with `tests/serve.mjs --save` in the built-in browser.

## Built page (steps 1.4, 1.7 to 1.9), 2 Dec 2026, version 0.1.0+e7d50e1-changed

- `node tests/build-check.mjs`: 17 of 17 checks passed (the game's script byte for byte and last in the body, no test code, three scripts, every script allowed by its hash and nothing else, no framing, doctype and charset first, one description, the build refuses a doctype, a `<head>`, a second script and test code).
- Served from `dist/` with its `_headers` by `tests/serve.mjs` in the built-in browser: the game runs under the content policy; a script added to the page afterwards was refused by the policy. First build: the game's script was refused, because browsers turn the file's Windows line endings into plain ones before hashing a script; the build now hashes the same way.
- About dialog opens and closes; the note under the menu buttons reads "Online play is not on this site yet."
- At 375 × 812 (phone): the notice covers the page; the menu behind it can be neither clicked nor focused.
- A forced error in the drawing code: the message with Reload and Close shows, and `__stats.errors` is 1.

## Phase 2: online play on the site (steps 2.1 to 2.5), 3 Dec 2026

wrangler 4.170.0 (`wrangler dev`, Cloudflare's workerd on this computer, no account); Node 24.14; Playwright's window-less Chromium for the browser tests. Smart App Control allows wrangler's workerd and esbuild.

### T2 The relay: `npm run test:relay` (`tests/t2.mjs`)

| | Test | Result | Target |
|---|---|---|---|
| T2.1 | The real stand-in (`room-shim.js`, run in Node) and relay, call by call against `lib/room.mjs`: two pages join, writes reach the other page, `null` and `undefined` clear a key, a key is replaced whole, a late joiner gets everyone's presence, an unchanged peer comes back as the same object and a changed one as a new object, a presence over 4,096 bytes is refused by both, exactly 4,096 is accepted, a page leaves, a page clears all its keys | 15 of 15 checks the same as the in-memory room | exactly what the artifact's room does |
| T2.2 | Eight scripted players, the host sending a 3.4 KB snapshot every 0.1 s, friends an order every 0.7 to 1.3 s | 1 minute: 6,958 messages, nothing lost or out of order; the host's snapshots delayed 1.3 ms median, 2.2 ms for 95 in 100, 4.1 ms worst. 20 minutes: 141,071 messages, nothing lost or out of order, nobody dropped; 0.9 ms median, 2.0 ms for 95 in 100, 12.2 ms worst | nothing lost or out of order; 30 ms or less for 95 in 100 |
| T2.3 | Ten rooms at once, eight players each | 1 minute: 70,140 messages, nothing lost, out of order or in the wrong room; 5.9 ms median, 9.0 ms for 95 in 100, 17.8 ms worst. 5 minutes: 353,360 messages, nothing lost, out of order or in the wrong room, nobody dropped; 4.9 ms median, 8.2 ms for 95 in 100, 23.0 ms worst | same; nothing in the wrong room |
| T2.4 | A presence over 4,096 bytes; a message over 8,192; 100 messages at once; a 13th connection; a connection from another website | refused with a message, connection kept, nothing passed on; closed (1009); closed (4003) after 60 had been passed on (the burst allowance); closed (4001), nobody told of it; 403 (the site's own address 101). Meanwhile the host's stream reached a friend whole and in order | each refused; the others notice nothing |
| T2.5 | One friend reading at 20 KB a second while the host sends 34 KB a second | the other friends: 1.6 ms for 95 in 100. **The slow friend's newest snapshot: 1.2 s old after the first seconds, 13.5 s after 40 s, growing** | others within target; the slow friend gets the newest snapshot, not a queue. **Fails: for 3.5** |
| T2.6 | The relay restarted with two pages in a room (1.7 s) | **Both pages are told the room closed (the game then hides online play); they do not come back** | back within 10 s, same peer ids. **Fails: for 3.7** |
| T2.7 | A room left empty | a page joining it 1.5 s later finds nobody and no presence; the rooms' database files on disk hold no rows of data | gone within a minute; nothing stored |

- T2.7 on disk: `wrangler dev` makes one small SQLite file per room under `site/.wrangler/` (ignored by git) holding only its own note of the room's name (`__miniflare_do_name`, local only); the room itself never writes. Whether Cloudflare evicts the empty room within a minute cannot be seen locally; nothing of it is kept either way.
- First runs found four problems, all fixed: the stand-in sent a key cleared with `undefined` as nothing (JSON drops it), so the relay kept it; the relay closed a 13th connection before handing it over, so the close never arrived (now it is refused outside hibernation, where the close is queued); the flood test spread its 100 messages over 1.5 s; and a timer in the test crashed the run.
- Hibernation was not forced in these tests (the local runtime decides when a quiet room sleeps), so "a woken room keeps everyone's presence" rests on the documented behaviour of `serializeAttachment`, not on a measurement.

### Online play in the browser: `npm run test:online` (`tests/online.mjs`)

Real game pages against `wrangler dev`, a test build with the bad-connection settings, every page on the plan's **good** connection (`?net=delay:20`, each way). Friends join only by opening the host's invite link and clicking. 20 s of each battle are watched.

| | Classic duel | 2 v 2, four people | 4 v 4, eight people | Target |
|---|---|---|---|---|
| Menu note, link, Copy | "Online play: host a game and send your friends the link."; hosting shows the link (`/#BTK9FS`) and puts it in the address bar; Copy copies | | | |
| Join by link | the friend's page goes straight to the room's games and lists the host's | 3 friends seated | 7 friends seated | |
| Muster, deploy, battle | both pages | all 4 | all 8 | |
| T4.1 moving unit drawn from its place | 1.7 map units median (1 in 20: 5.4, worst 5.5) | 1.7 (5.5, 5.6) | 1.1 (5.8, 6.1) | median 15 or less |
| T4.2 largest move between frames | 1.0 × top speed; none over 3×, none backwards (1,227 frames) | 1.1×; none (2,416 frames) | 1.9×; none (2,130 frames) | none over 3×, none backwards |
| T4.3 snapshot age | 63 ms median, 98 for 95 in 100, 115 worst | 63, 113, 131 | 52, 109, 152 | 95 in 100 under 250 ms |
| T4.4 a friend's order | reached the host in 80 ms; **the unit turned on the friend's page after 360 ms** | 94 ms; **387 ms** | 86 ms; **394 ms** | turns within twice the delay + 200 ms = 240 ms. **Fails: for 3.4/3.5** |
| T4.6 end screen and report | same winner and losses; report identical | same | same | equal on every page |
| T4.7 into a friend's page | 15.5 KB a second (most 15.8) | 18.1 (18.5) | 23.3 (25.9); the host sends 25.5 KB a second | 40 KB a second or less |
| Rematch | round 2 starts on both | on all 4 | on all 8 | |
| Script errors | none | none | none | none |

- **T4.4:** the order itself is fast (80-94 ms to the host). The friend's own unit turns only when the host's next snapshot comes back with it, and with 7.5 snapshot parts a second (W4, T1.4) that adds up to about 0.1-0.13 s, plus the trip back. Step 3.4 (draw between snapshots, carry units on toward their target) and step 3.5's timer fix (10 parts a second) both bear on it; the target counts the turn from the order, so turning the friend's unit on its own page at once would meet it.
- T4.6 compares the report's text without the marks each page puts on its own army and team ("(you)", "(your team)").
- The battles here end early (one side concedes after 20 s), so these are the numbers of an opening, before the big melee; T4.1's median of 1-2 map units is for units marching. T1.5's perfect-connection numbers for a whole 8-army battle (5.5 median, 33.4 worst) stay the measure for step 3.4.
- WebKit: two pages on the normal build (content policy `connect-src 'self'`) connect through the relay and see each other's games; round trip 17 ms. Firefox: still blocked by Smart App Control.

### Other checks after the changes

- `node tests/build-check.mjs`: 19 of 19 (now four scripts, the stand-in just before the game; no bad-connection settings in the normal build, kept in a `--test` build).
- T1.1: 6 of 6 Classic battles identical to `classic.html`, with the invite-link changes in the game file.
- T1.4 and T1.5: as in Phase 1 (largest presence 3,874 bytes, a unit's news every 0.267 s; the friend's page ends with 0 differences).
- In the built-in browser under `wrangler dev`: the hosting panel shows the link box and Copy button in the game's style; the address bar carries the room.
- The first 20-minute run lost its numbers: the test computed the worst delay with `Math.max(...list)`, which overflows the call stack at about 84,000 values. Fixed (here and in `online.mjs`) and run again.
- `npm install` of wrangler reported an advisory for `ws` inside miniflare (wrangler's local runtime). It is a development tool on this computer only and is not part of the site; nothing was changed for it.

## Phase 3: smooth online play (steps 3.1 to 3.9), 3 Dec 2026

Same tools as Phase 2 (wrangler 4.170.0 `wrangler dev`, Node 24.14, window-less Chromium; Edge in real windows for the hidden-tab test). Nothing deployed.

**How the online tests are set up now.** The plan's four connections are named presets of the bad-connection settings: good `delay:20`, average `delay:80,jitter:20`, poor `delay:200,jitter:60,stall:1/30`, bad `delay:400,jitter:100,stall:2/20` (each way). `--net=` puts the friends on that line; the host stays on good unless `--host-net=` says otherwise, since the host's line is tested by T5.5. T4.3 now measures the true age of a friend's news (the host's battle time minus the newest battle time on the friend's page), not the time since a message arrived, which stayed near 63 ms on every line and hid the delay.

### T1 and T2 after the changes

| | Test | Result | Target |
|---|---|---|---|
| T1.1 | 6 Classic battles against `classic.html` | identical, after every change to the game file | identical |
| T1.4 | Host's snapshot parts at 30 frames a second | 10 a second (was 7.5); a unit's news every 0.2 s (was 0.267) | 10 |
| T1.5 | 8-army battle, a friend's units against the host's, perfect connection | 1.1 map units median, 3.4 for 1 in 20, 23.9 worst (was 5.5 / 16.6 / 33.4); 0 differences at the end | |
| T2.5 | One friend reading at 20 KB a second while the host sends 34 KB a second | the slow friend's newest snapshot 1.2 s old after the first seconds, 1.6 s after 40 s (was 13.5 s and growing); the others 1.2 ms | the slow friend gets the newest, not a queue. **Passes** |
| T2.6 | The relay restarted (1.5 s) with two pages in a room | both back with the same peer ids and presence | back within 10 s. **Passes** |
| T2.8 | Drop-outs (new) | a 2 s drop: same id and presence, the others told nothing; a wrong key gets another id; the same id and key replace a connection that still looks open; no return: reported gone after 10.0 s; a normal close: gone at once (38 ms); 15 s of silence: gone after 26.7 s | |
| T2.9 | The daily allowance used up (new; `PRETEND_FULL=1`) | the room's WebSocket is closed with 4002 | a clear refusal |
| T2.1, T2.4, T2.7 | as in Phase 2 | pass | |

### Online play: `npm run test:online`

**Fog of war online (`--fog`), 4 Dec 2026, after the fog fixes, local relay, good line.** Duel and 2 v 2: everything passed; fog on and drawn on all 4 pages of the 2 v 2 (20 enemy units hidden on each at the check); T4.1 0.5 map units median, T4.3 150 ms for 95 in 100, no script errors, rematches start. The duel's first run failed T4.6 once: the report's chart ended "0:41" on the host's page and "0:42" on the friend's, all numbers equal; three runs after it (two with fog, one without) passed. An occasional rounding of the end time on a friend's page, there before the fog work; not fixed.

**Six and seven people (new games `team6` and `ffa7`), 3 Dec 2026, version 0.1.0+783d3dc, local relay.** `team6` is 3 v 3 (6 armies, 54 units, the large field); `ffa7` is all against all of seven (7 armies, 49 units, Crossroads, large field). All checks passed on both lines, rematches included, no script errors.

| | 3 v 3, good | 3 v 3, average | 7 all against all, good | 7 all against all, average | Target |
|---|---|---|---|---|---|
| Places taken through the link | 5 of 5 | 5 of 5 | 6 of 6 | 6 of 6 | all |
| T4.4 order at the host; unit turns on the friend's page | 92 ms; 103 ms | 157; 103 | 84; 104 | 148; 91 | 240 / 360 |
| T4.1 moving unit drawn from its place (median, 1 in 20, worst) | 0.4, 3.1, 5.1 | 1.0, 3.8, 5.8 | 0.7, 2.0, 3.1 | 1.5, 5.4, 7.6 | median 15 |
| T4.2 moves over 3× top speed, backwards | 0, 0 (4,404 frames) | 0, 0 (4,836) | 0, 0 (4,412) | 0, 0 (4,414) | none |
| T4.3 true age of news (median, 95 in 100; first and last quarter) | 116, 150; 124 → 125 | 183, 217; 179 → 179 | 116, 167; 112 → 116 | 183, 233; 199 → 176 | 250 / 350, not growing |
| Connection sign yellow / red | 1.5% / 0 | 0 / 0 | 0.6% / 0 | 1.5% / 0 | |
| T4.7 into a friend's page (median, most) | 25.0 KB/s, 29.5 | 24.6, 27.5 | 22.6, 27.6 | 22.6, 27.6 | 40 KB/s |
| The host sends | 25.1 KB/s | 24.7 | 23.1 | 23.1 | |
| T4.6 end screen, winner, losses, report the same on every page | 6 of 6 | 6 of 6 | 7 of 7 | 7 of 7 | all |
| Rematch | all 6 | all 6 | all 7 | all 7 | all |

The host's page sends its snapshots once, about 25 KB a second (0.2 Mbit/s), and the relay copies them to every friend, so the host's upload does not grow with the number of friends.

| | Average, 2 v 2 | Poor, 4 v 4 | Bad, 2 v 2 | Target |
|---|---|---|---|---|
| T4.1 moving unit drawn from its place | 1.4 map units median (1 in 20: 4.0, worst 5.8) | 0.7 (4.2, 5.1) | 3.2 (36.5, 47.9) | 15 / 40 / playable |
| T4.2 largest move between frames | 2.7 × top speed; none over 3×, none backwards (2,230 frames) | 1.9×; none (4,670) | 2.6×; none (4,424) | none |
| T4.3 true age of a friend's news | 167 ms median, 217 for 95 in 100 | 317, 384 | 533, 1,984; 768 ms on average in the first quarter of the watch, 474 in the last | under 250 / 600 / not growing |
| T4.4 a friend's order | at the host after 144 ms; **the unit turns on the friend's page after 91 ms** | 277 ms; 86 ms | 522 ms; 102 ms | twice the delay + 200 ms |
| Connection sign | | | red in 4.9% of frames, yellow 9.6% | red on the bad line |
| T4.6 end screen and report | the same on every page | | | |
| T4.7 into a friend's page | 18.2 KB a second | 25.5 KB | 18.2 KB | 40 KB or less |
| Rematch, script errors | starts on all; none | | | |

- The Classic duel on the average line passes too. The good line: see the full run below.
- Problems found and fixed on the way: units slid backwards on the poor line when a late snapshot pulled them back (now they turn before moving, and a step against the unit's own heading is held back); units ran on past the host after its battle stopped (the host's clock is now watched: no carrying on while it stands still); the report's time read 0:41 on one page and 0:42 on another (the host's end time now travels in the snapshot).
- On the bad line one earlier run had one move of 3.8× top speed and one rematch that did not start; the last run had neither. With news up to 2 s late, an occasional catch-up jump is to be expected; the rematch is worth watching in T8.
- T4.8 (friends on a 1 Mbit/s line, 5 minutes): passes. 2 v 2, the battle ran 301 s: news 100 ms behind the host's battle (median), 134 for 95 in 100, 488 worst; 96 ms on average in the first quarter of the watch, 92 in the last (steady); 18.6 KB a second into a friend's page (26.0 at most); units 0.4 map units from their place (median, worst 5.5); a friend's unit turned 104 ms after the order; end, report and rematch the same on every page. (Its "largest move 11.2 times top speed" was 0.8 map units in a 1 ms frame; T4.2 counts only moves over 1 map unit.)

### Trouble: `npm run test:trouble` (`tests/trouble.mjs`, new)

| | Test | Result | Target |
|---|---|---|---|
| T4.5 | Orders during a 2.5 s stall | none at the host after 1 s; after 4 s both units have their orders, the unit ordered twice the second | arrive in order, nothing lost |
| T5.3 | A friend's line drops 5 s | army stays theirs; reconnected; 2 s later units 0 map units from their place; a new order reaches the host | stays theirs, back within 10 s |
| T5.4 | A friend's line drops 15 s | the computer takes over at Major after 10.1 s; the friend's page says "Connection lost"; everyone else sees "A friend has left: the computer takes over the Macedonian 2 army." | |
| T5.5 | The host's line drops 5 s / 15 s | 5 s: every friend still in the battle with their army, a friend's battle clock moved 100.9% of real time; 15 s: friends told "The host left the game" after 10.1 s | |
| T5.10 | A friend's computer sleeps 60 s (scripts paused) | the computer takes over after 25.4 s (15 s silence + 10 s kept); on waking the page says "Connection lost" | |
| T5.6 to T5.9, T5.11 | Leaving warning, version, a busy game, a full room, the daily limit | all pass; the old page gets Reload instead of Join; "Online play is full for today. It is back after midnight UTC.", Host hidden, solo still starts | |
| T3.2 | Host's processor slowed 6 times (16-17 frames a second) | the friend's battle at 99.7-100.2% of true speed. 20 times (2-3 frames a second): the host keeps 30-65%, and its page can be too busy to read its line for 15 s, so it drops (reported, not a target) | true speed at 6× |
| T5.1 | Host's tab covered, then its window minimised, 15 s each (Edge, real windows) | the friend's battle at 100.6% and 99.6% of true speed (was 26% before the timer worked without "hidden") | true speed |
| T5.2 | A friend's tab covered 10 s | 1 s after it comes back units are 0 map units from their place; no pile of messages | within 15 |

- **T5.1 and T5.2 changed how they judge:** Edge under Playwright slows a covered or minimised window's frames without ever reporting the page hidden (`document.hidden` stayed false), so the tests judge the speed and record what the browser said. The game was changed to match: the host's timer steps the battle whenever frames stop, hidden or not. The first try at that also stepped a frame backwards when the timer had just passed it (the "negative radius" error and 93% speed); fixed.
- **T5.10 is simulated** with the debugger pausing the page's scripts, since telling window-less Chromium the page is frozen left its timers running.
- The 20× processor run also found the room stand-in sending on a socket it was closing (an error message, nothing lost); fixed.
- These were short runs (15 s hidden); the full-length runs are in the full run below.

### Notes

- **Line endings.** Commits 3981955 and f10c253 saved `gaugamela-poc/index.html` with LF line endings by accident (a shell edit); fbb3cb1 put CRLF back, so its diff shows the whole file. The real change against a57e297 is about 100 lines. The file is now checked for one CR per line after every edit.
- What the tests cannot show: a real distant relay, home Wi-Fi and phones (T8); Cloudflare's real refusal when the allowance is used up; how Safari and Firefox treat hidden tabs.

### Full run (step 3.10), 3 Dec 2026, 15:28 to 16:51, game at commit 7e0e9e2

| Run | Result |
|---|---|
| `npm test` (build check, T1.1 to T1.5, T1.2 with 300 battles) | all passed (219 s) |
| `npm run test:e2e`, browser part (`e2e.mjs`) | 53 of 55 checks pass. Fails: Firefox does not start (Smart App Control, as before); **T3.6: 159 KB with both fonts against 150 KB** (152 in Phase 1; the menu alone 85 KB, usable after 1.4 s on a fast line and 1.8 s at 1.6 Mbit/s, targets 2 s and 5 s). Because `test:e2e` stops at a failure, its `online.mjs` was run on its own at the end (good line, below). |
| `online.mjs` good line: duel, 2 v 2, 4 v 4 | all pass. T4.1 0.4-0.8 map units median (worst 9.1); T4.2 none over 3× or backwards; T4.3 84-100 ms median, 134-150 for 95 in 100; T4.4 the unit turns after 86-109 ms (target 240, was 360-394 in Phase 2); T4.7 15.9 / 18.5 / 25.5 KB a second; rematches start |
| average line | all pass. T4.1 0.9 median; T4.3 167-183 ms median, 217 for 95 in 100 (target 350); T4.4 107-109 ms |
| poor line | all pass. T4.1 0.7-0.9 median (worst 12.2); T4.3 317 ms median, 414-534 for 95 in 100 (target 600); T4.4 103-110 ms |
| bad line | all pass, rematches included. T4.1 3.6-4.6 median (1 in 20 up to 24.7); T4.3 550 ms median, 1.7-2.2 s for 95 in 100; connection sign red in 4.6-4.8% of frames; T4.4 90-110 ms to turn on the friend's page (one friend's order in the 4 v 4 took 1.7 s to reach the host, a stall on that line) |
| `npm run test:relay` (T2.1 to T2.9; T2.2 20 minutes, T2.3 10 rooms 5 minutes) | all passed. T2.2: 141,204 messages, none lost, 2.0 ms for 95 in 100; T2.3: 353,290 messages, none lost or in the wrong room, 8.4 ms; T2.5: the slow friend's newest snapshot 1.2 s old at the start, 1.6 s after 60 s |
| `npm run test:trouble` at full length (60 s hidden, 30 s for the friend, 60 s asleep) | all passed. T5.1: 98.1% of true speed with the host's tab covered 60 s, 99% minimised 60 s; T5.10 taken over after 26.7 s; T3.2 6× slower: 100% |
| `npm run test:soak` (30 minutes, Edge) | memory 3.75 to 3.77 MB, page nodes 1,254 steady, no errors; **processor 26.4% of one core against 15%** (32.6% in Phase 1; the end screen keeps drawing the field every frame, for the owner to decide) |

Open after the full run: T3.6 (9 KB over), the soak's processor use, Firefox not yet run (first run on Linux 13 Dec 2026, issue 2). Everything else in the plan that can be tested on this computer passes.

**Both fixed the same evening (owner's yes):**
- **Soak processor:** behind an open end screen the field is drawn 15 times a second instead of at the screen's rate (`frame()`, drawing only; T1.1 identical). A 5-minute soak in Edge: **8.3% of one core** (was 26.4%), memory 3.71 to 3.73 MB, page nodes steady, no errors.
- **T3.6:** the fonts trimmed (see Fonts above): **128 KB with both fonts** (was 159), menu 85 KB, usable after 1.4 s on a fast line and 1.8 s at 1.6 Mbit/s. The perf group of `e2e.mjs` passes in full (T3.1 to T3.6).

Still open then: Firefox (blocked by Smart App Control on this computer). Since 13 Dec 2026 it runs on GitHub's Linux runner (issue 2, top of this file).

## Pause online (D4, issue 16), 13 Dec 2026, branch issue-16-online-pause on 08062dc

Cloud session (Linux, 4 cores shared with other builders; load average 11 to 17 during the runs), window-less Chromium, local relay under `wrangler dev`, good line (`delay:20`).

| Run | Result |
|---|---|
| `node tests/build-check.mjs` | all 20 checks pass |
| `node tests/t1.mjs 1.1` | Classic 6 of 6 battles identical to `classic.html` |
| `node tests/t1.mjs 1.4` (now with a 3-second pause at 20 s) | pass: largest presence 3,874 bytes (unchanged), none refused, news every 0.2 s; during the pause the friend's page shows "Paused by Persian 1", the host's battle time and the friend's units stand still, then it goes on; T1.5 0 differences |
| `online.mjs duel team4` | all 38 checks pass. Pause: every page shows "Paused by Player 3" 163-287 ms after the friend's Space (target 500); 1.5 s later battle time, report samples and units unchanged on all 4 pages; the host's `step` (the hidden page's timer) does not move the battle; resumed by another friend's button, every page goes on after 314-450 ms, then 3 s with 69 unit moves, at most 1.62 times top speed, no jumps, none backwards; a second pause ended by itself after 60.0-60.2 s; a third refused with "You have used both your pauses in this battle."; host's largest presence 2,423 bytes |
| `online.mjs` (all five), under the heaviest load | the pause checks all pass; host's largest presence 2,423 (2 v 2), 3,102 (3 v 3), 2,927 (all against all of 7), 3,242 (4 v 4) bytes. 8 timing checks failed with the machine overloaded: T4.3 in team4, team6, ffa7, team8 (95 in 100 at 300-567 ms against 250), T4.2 in team4, team6, team8 (1-2 moves over 3 times top speed, during the watch before any pause), and T4.6 in team4 (the report chart's end read 0:49 on the host and 0:50 on friends; see below). The same team4 and duel passed in full on the rerun above |

Finding outside this issue: the report chart's last time comes from the host's end time rounded to tenths (`E` in the snapshot), so a battle that ends at x.95 s or later shows one second more on friends' pages than on the host's (T4.6 compares the text).

After merging main (review round 1): a fifth pause check writes a third request straight into the friend's presence, past its own count; the host ignores it (no page paused, that army's pauses used 2). `build-check` passes, T1.1 6 of 6, T1.4 pass (3,874 bytes). `online.mjs team4` twice with load average 12-13: every pause check passes (shown on every page after 237-487 ms; resumed after 341-562 ms, no jumps; automatic end after 60.0-60.2 s; host's largest presence 2,415 bytes); T4.3 failed both times in the watch before any pause (95 in 100 at 283 and 333 ms against 250), as in the loaded runs above.

## Relay restarts keep their port (issue 45), 13 Dec 2026, branch issue-45-t2-6-port on 598ce19

Cloud session (Linux, 4 cores shared with other builders; load average 4 to 8 during the runs). Test helpers only; the game file, relay and stand-in are unchanged.

What changed in `tests/lib/relay.mjs`: each run claims its relay ports in `<tmp>/field-of-kings-relay-ports/<port>` (its process id; the file is created only if missing, so two runs starting together cannot both take a port; kept until the run exits, a claim of a process that has ended is taken over). Other runs skip a claimed port even while its relay is stopped for a restart. `startRelay(port, { strict: true })` starts on exactly that port or throws an error naming it (claimed by another run: at once; held by another program: after 10 s). T2.6 and T2.9 restart with `strict` on `relay.port`. Wrangler now gets `--inspector-port 0`: two wranglers starting at the same moment both took the debugger port 9229 and one stopped with "Address already in use", seen twice in the side-by-side runs before this. `t2.mjs`, `online.mjs` and `trouble.mjs` take `--port=N`.

| Run | Result |
|---|---|
| `node tests/build-check.mjs` | all build checks pass |
| `node tests/t1.mjs 1.1` | Classic 6 of 6 battles identical to `classic.html` |
| `npm run test:relay -- --minutes=1 --rooms-minutes=1` (twice) | all T2 checks pass both times; 8793 was held by another builder in the second run, so it ran on 8794 and restarted there. T2.6 restart 3.2 s and 2.2 s; T2.2 7,301 messages, 0 lost, 7.4 / 5.5 ms for 95 in 100; T2.3 72,849 / 73,010 messages, 0 lost, 20.6 / 8.7 ms for 95 in 100 |
| `node tests/t2.mjs 2.6 --port=8893`, two runs side by side, started 0, 2 and 4 s apart (3 pairs) | all 6 runs pass all three T2.6 checks; each pair split over 8893 and 8894 and each restarted on its own port in 1.6 to 3.3 s; the claim files were gone afterwards |
| New T2.6 check: while this run's relay is stopped, another run asking for its port | gets another port (8894 to 8896 seen) and this run restarts on its own. With the claim check turned off (old behaviour) the other run got 8893: the check fails |
| New T2.6 check: a restart on a port another program holds | fails after 10 s with "port N is still taken after 10 s; the relay cannot restart there" |

Before these changes, side by side (strict restarts but no claims yet): two runs started at the same moment both reported their relay up on 8893 (the second wrangler could not bind, and the page the first one served is the same checkout's), and one run then failed its strict restart with "port 8893 is claimed by another test run". One earlier pair under load average 8 also had a T2.6 restart (4.4 s) whose pages were not back within 10 s; not seen again in the 8 runs after the inspector-port change.

Not run: `online.mjs` and `trouble.mjs` (no Playwright browsers in this session; their change is only the `--port=` option and the pretend-full relay asking for `relay.port + 1`), and the coverage report (it needs the browser suites). Coverage cannot change: no measured file (game script, `worker.js`, `room-shim.js`, `build.mjs`) was touched.

## Computer allies answer pings (D7, issue 22), 14 Dec 2026, branch issue-22-ally-pings

Cloud session (Linux, 4 cores shared with other builders), window-less Chromium (headless shell 1243), local relay under `wrangler dev`, good line.

| Run | Result |
|---|---|
| `node tests/build-check.mjs` | all checks pass |
| `node tests/t1.mjs 1.1` | Classic 6 of 6 battles identical to `classic.html` |
| `npm run test:unit` | 44 checks pass |
| `node tests/scenarios.mjs` | all 18 pass; the 15 earlier results unchanged (`--update` only added the three new ones). `ping-2v2-attack-fog`: 2 units answer, 0 targets unseen by their team, both nearer the point or fighting there after 12 s, back to the plan after 32 s. `ping-2v2-help`: 1 cavalry unit. `ping-2v2-hold`: 9 units within 400 hold, largest move while not fighting 11 |
| `node tests/online.mjs allyping` | all 10 checks pass. Solo 2 v 2: "Attack here" sends 2 units of the computer ally, toast "Macedonian 2: on our way", 1066/1000 -> 970/689 from the point after 4 s. Online: a friend's "Attack here" sends 2 units of the host's computer ally of the friend's team (army 3), the friend's page shows the toast, both at their targets by the point after 4 s; the host's own ally does not answer; the host's "Hold" holds 8 units and the friend's page draws them holding |

After merging main with issue 55 (field-edge clamp, 14 Dec 2026): build-check, unit-build (53), unit (44), T1.1 6 of 6 identical, scenarios all 19 pass with no stored result changed (the three ping battles give the same results as before the merge).

Review round 1: the host now answers a friend's message only when the army's place is 'p' with that peer (as for orders), not by the page's own `g.slot`. `online.mjs allyping` adds forged messages (the friend naming the host's army and the 2 computer armies; a watcher dressed as the friend naming the friend's army): 0 units answered; with the old `B.slot === g.slot` test the same check failed (1 answered). Also the friend's page draws exactly the host's 8 holding units. All 11 checks pass; build-check, unit (44), T1.1 6 of 6 identical.

## Touch controls for tablets (D9, issue 26), 14 Dec 2026, branch issue-26-touch

Cloud session (Linux, 4 cores shared with other builders), Playwright 1.65.2 with the installed Chromium (headless shell 1243, linked under the 1255 name Playwright asks for); WebKit and Firefox are not installed in this session.

| Run | Result |
|---|---|
| Line endings of `gaugamela-poc/index.html` | 0 of 5,753 lines without CRLF |
| `node tests/e2e.mjs tablet` | all 43 checks pass (40 s). A touch-only phone on its side (812 x 375) gets the notice. At 800 x 1100 and 1024 x 768 (Chromium tablet emulation, `isMobile` + `hasTouch`): the game, not the notice; menu 52 buttons, muster 19, deploy 7, battle 9-10 (order bar with Halt and Order, Concede, Keys, Sound), end screen 3, every one at least 44 px and reached by a tap at its middle; a unit dragged 173 / 135 by finger while deploying; a second finger ends that drag and zooms; tap selects, a tap on open ground clears, a drag box selects 9 / 10 units; pinch to twice the spread zooms 0.60 to 1.20 about the fingers' middle; two fingers moved (100, 80) pan the view (100, 80); minimap tap to (0.25, 0.50) and drag to (0.75, 0.30); Order on: a tap moves the unit 100 away, a tap on an enemy attacks, a drag lines up 3 units 220 long facing the drag (0 degrees); Halt, Charge and the King's ability by button; 0 mouse events on the field from touches; Concede in two taps, "Defeat" with the report, Main menu by tap; no errors |
| `node tests/e2e.mjs --browsers=chromium` (perf under `xvfb-run -a`, `PERF_REPORT_ONLY=1`) | all 140 checks pass, 3 speed targets missed and reported only (T6.3 camera 639 / 609 / 714, T3.2 4 times slower 17.5 frames/s, T3.3 14.7 frames/s), 219 s; T6.5 phone notice passes in Chromium; every earlier input and orders check passes |
| `node tests/online.mjs` (Chromium, `PERF_REPORT_ONLY=1`) | all online checks pass (163), 2 timing targets missed and reported only (team8 T4.2 one move of 15.8 times top speed; watch T4.3 267 ms for 95 in 100), about 10 minutes |
| `node tests/build-check.mjs`, `node tests/unit-build.mjs`, `npm run test:unit`, `node tests/t1.mjs 1.1`, `npm run test:relay-unit`, `npm run test:scenarios` | all build checks; 53 build tests; 49 unit checks; Classic 6 of 6 battles identical to `classic.html`; 121 relay and stand-in checks; all 40 scenarios with no stored result changed |
| `npm run coverage -- --quick` (with the `tablet` group added to it) | gate passed: game 89.6% (3,731 of 4,165), relay 100%, stand-in 100%, build 97.4%, overall 90.5% (4,149 of 4,586); floor raised from 89.5 / 90.4 |

Review round 1 (Order could lock a touch player out): Order now turns itself off when nothing of yours is selected (the selected unit routed or died) and is reset at every battle start. Two new `tablet` checks per size: Order on, the selected unit routs, Order turns off and a tap selects another unit; a new battle starts with Order off although it was on at the end of the last. Runs after the fix: CRLF 0 of 5,755 lines without CR; build-check passed; unit-build 53; unit 49; T1.1 6 of 6 identical; relay-unit 121; scenarios all 40 unchanged; `e2e.mjs tablet` 47 checks pass (45 s); `PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs --browsers=chromium` all 144 checks pass, 3 speed targets reported only (T6.3 camera 612 / 625 / 698, T3.2 16.5 frames/s, T3.3 13.9 frames/s), 226 s.

## All against all: the computer turns on the leader (D8, issue 23), 14 Dec 2026, branch issue-23-turn-on-leader

Cloud session (Linux, 4 cores shared with another builder), Node 22, balance runs on 2 worker threads.

Job lists: `node tests/balance/make.mjs ffa --armies 4 --rounds 20 --seed 23` (80 battles: every army starts 20 times from
each place) and `--armies 6 --rounds 12 --seed 23` (72 battles), Macedonians on Crossroads, abilities on, objectives off
(so the 12-minute clock of the new modes applies). "Before" = `origin/main` at 844ed07 through `run.mjs --game`; "first
try" = the rule without the clear-choice margin; "after" = the rule as merged (`MAIN_GAP` 1.1). The leader at half time is
the army with the most men still fighting at half the battle's length (`half` in each result line, new in `lib.mjs`;
`sum.mjs` prints its win rate; ties are left out). Time: 3.4-5 min for the 80 battles of four, 8-10 min for the 72 of six.

| | Before | First try | After |
|---|---|---|---|
| Four armies, wins by place 0 / 1 / 2 / 3 | 25 / 25 / 12 / 18 (31.3 / 31.3 / 15.0 / 22.5%) | 23 / 19 / 22 / 16 (28.7 / 23.8 / 27.5 / 20.0%) | 22 / 19 / 17 / 22 (27.5 / 23.8 / 21.3 / 27.5%) |
| Four armies, the leader at half time wins | 62 of 80, 77.5% (95% 67-85) | 50 of 79, 63.3% | 51 of 80, 63.7% (95% 53-73) |
| Four armies, average length | 4.8 min | 5.2 min | 5.1 min |
| Six armies, wins by place 0 to 5 | 10 / 11 / 11 / 12 / 13 / 15 (13.9-20.8%) | 3 / 18 / 19 / 2 / 7 / 23 (2.8-31.9%) | 9 / 10 / 17 / 13 / 12 / 11 (12.5-23.6%) |
| Six armies, the leader at half time wins | 50 of 72, 69.4% (95% 58-79) | 39 of 71, 54.9% | 42 of 71, 59.2% (95% 47-70) |
| Six armies, average length | 6.2 min | 6.1 min | 6.1 min |

Every battle ended (0 draws, 0 past the time limit). The first try sent both neighbours of the top and bottom starts of six
at them (a probe: army 1 picked army 0 at 997 map units over army 2 at 998), so those places won 3-4%; with the margin a
near tie gives no main enemy and the units fight the nearest as before, and the main enemy appears once one army has
clearly more men or more points. With the 95% ranges about +/-10 points at these sizes, no place wins clearly more than
another after the change; the leader at half time wins 14 and 10 points less often.

| Run | Result |
|---|---|
| CRLF check of the game file | 5,799 lines, all CRLF |
| `node tests/build-check.mjs` | all build checks passed |
| `node tests/unit-build.mjs` | all 53 build tests passed |
| `npm run test:unit` | 57 checks pass (8 new in `mainFoe`: no main enemy when two neighbours stand equally near; the army keeping more men is chosen; a nearer army worn down to a fifth gives way by share / distance; kept 10 s, then chosen again; a far army's score lead wins with objectives; an army hidden by fog is never chosen; a main-enemy unit at 140 is taken over the nearest at 100, not at 160, and the filter still applies; -1 and the nearest in team battles and Classic) |
| `node tests/t1.mjs 1.1` | Classic 6 of 6 battles identical to `classic.html` |
| `npm run test:relay-unit` | all 121 checks pass |
| `node tests/scenarios.mjs --update`, then without | all 40 pass; the 25 all-against-all results changed (ffa-4, ffa-7 fog, both fast floods, ffa-clock-01 to -20, ffa-6-idle-army, whose idle army still loses), the 15 others unchanged |
| `node tests/online.mjs ffa7 --port=8995` (Chromium, `PERF_REPORT_ONLY=1`) | every check passes; host's largest presence 2,927 bytes; timing targets T4.2 (one jump) and T4.3 (232 ms median) missed on the busy machine, reported only. A first run without `PERF_REPORT_ONLY` failed only T4.3 (768 ms median) while two balance workers ran beside it |
| `npm run coverage -- --quick` | gate passed: game script 89.9%, relay 100%, stand-in 100%, build 97.4%, overall 90.8% (browser reports 19 / 19); scenarios inside it all 40 pass. One e2e check failed on the busy machine: T6.3 camera speed at 30 / 60 / 144 frames a second 607 / 616 / 690 map units/s (the 144 screen measured 114.9 frames/s; camera code untouched; battle speed 0.999 / 1.000 / 1.001 passed); 129 other e2e checks passed |
| Not run | Firefox and WebKit (not installed in this session) |

## Fog of war balance (issue 25), 14 Dec 2026, branch issue-25-fog-balance on 7588ca9

Cloud session (Linux, 4 cores, nothing else heavy), Node 22, balance runs on 3 worker threads. The tables below are the game
at 7588ca9 (before the `scout` fix at the end of this section; its effect is measured there). Every run was played twice from the same job list seed (25): with fog (`--x 3`, abilities and fog) and without (`--x 1`,
abilities only), so the same battle numbers start from the same seeds and armies. Objectives off, so the new modes'
12-minute clock applies.

```sh
node tests/balance/make.mjs rr  --size 2   --rounds 15 --seed 25 --x 3   # 840 battles (105 per ordered pair of nations, 210 per nation); --x 1 the same without fog
node tests/balance/make.mjs ffa --armies 4 --rounds 20 --seed 25 --x 3   # 80 battles, four Macedonian armies, each starts 20 times from every place
node tests/balance/make.mjs ffa --armies 6 --rounds 15 --seed 25 --x 3   # 90 battles, six Macedonian armies, 15 times from every place
node tests/balance/run.mjs <jobs> --out <results> --workers 3
```

Time: 2 v 2 673 s with fog and 637 s without (1.25 and 1.32 battles a second); four armies 74 and 63 s; six armies 153
and 138 s. 15 rounds of 2 v 2 (not the December 20) to fit the session: 210 battles a nation gives a 95% range of about
+/-6.5 points; 80 or 90 battles a start place about +/-9. New in the result lines (`lib.mjs`, `run.mjs`): `c1`, the battle
time of the first man lost, and `m180`, the men still fighting per army at 3:00 (when the fog lifts); every other field
is unchanged (9 battles played with the tools of `origin/main` and with these: identical lines once the two fields are
taken out).

### 2 v 2 round-robin

| Nation | With fog | 95% range | Without fog (same seeds) | Change, paired (95%) | Dec 2026 |
|---|---|---|---|---|---|
| Sparta | 61.2% | 54.5-67.6 | 53.3% | +7.6 (+/-6.7) | 50% |
| Rome | 56.9 | 50.2-63.5 | 56.7 | +0.5 (+/-5.5) | 58 |
| Persia | 49.0 | 42.4-55.8 | 53.8 | -4.8 (+/-5.1) | 49 |
| Athens | 48.3 | 41.6-55.1 | 37.6 | +10.5 (+/-5.6) | 44 |
| Vikings | 48.3 | 41.5-55.1 | 45.7 | +2.9 (+/-6.5) | 51 |
| India | 47.4 | 40.7-54.1 | 56.2 | -9.0 (+/-5.4) | 50 |
| Qin | 46.9 | 40.2-53.7 | 51.9 | -4.8 (+/-6.2) | 55 |
| Macedon | 41.9 | 35.4-48.7 | 44.8 | -2.9 (+/-5.6) | 43 |

"Change, paired": the battles a nation won with fog and lost without, less the reverse, over its 210 battles (the range
from those battles alone, so tighter than the two runs' ranges side by side).

| | With fog | Without fog |
|---|---|---|
| Average length (median, longest) | 216 s (202, 469) | 214 s (206, 391) |
| Still being fought at 3:00 | 531 of 840 (63.2%) | 555 (66.1%) |
| The team leading at 3:00 wins | 81.9% of 531 | 86.5% of 554 |
| South / north wins | 49.8 / 50.2% | 50.4 / 49.6% |
| First man lost | 9.4 s on average, at the same moment in all 840 pairs | the same |
| Same winner with and without fog | 681 of 840 (81.1%) | |
| By field, fog / no fog: length, still on at 3:00 | plain 213 / 211 s, 158 / 180; river 223 / 221 s, 196 / 195; hills 213 / 209 s, 177 / 180 | |

Every battle ended (no draw, none past the limit). Before the `scout` fix below, Sparta was the one nation above 60% with fog: 61.2%, but its range
(54.5-67.6) reaches well inside 40-60, and the same seeds without fog gave it 53.3% (the pooled no-fog figure of issue 19
was 54.8%). The fog moved it 7.6 +/- 6.7 points up, Athens 10.5 +/- 5.6 up and India 9.0 +/- 5.4 down: the fog changes
which enemy a unit may pick (`nearestEnemy` only takes seen enemies; behind a hill only within 450), and one unit's choice
decides a battle in 19% of the pairs. By field the fog's gains are on the plain and in the hills (Sparta 47 / 81 / 55%
on plain / river / hills with fog, 37 / 80 / 43% without; Athens 26 / 90 / 29% against 14 / 89 / 10%). `NK` is not changed
here (issue 25's rule); with every nation's range reaching into 40-60, no nation was clearly outside it, and with
the fix (below) Sparta is at 56.7%.

### All against all on Crossroads, start places (six or four Macedonian armies)

| | Four, with fog | Four, without | Six, with fog | Six, without |
|---|---|---|---|---|
| Wins by place 0 / 1 / ... | 19 / 21 / 18 / 22 (23.8 / 26.3 / 22.5 / 27.5%) | 22 / 21 / 19 / 18 (27.5 / 26.3 / 23.8 / 22.5%) | 20 / 13 / 13 / 13 / 18 / 13 (14.4-22.2%) | 17 / 17 / 19 / 14 / 10 / 13 (11.1-21.1%) |
| Average length (median, longest) | 318 s (313, 466) | 294 s (294, 397) | **537 s (544, 688)** | 370 s (366, 463) |
| Past 8:00 | 0 | 0 | **71 of 90** | 0 |
| Still being fought at 3:00 | 80 of 80 | 80 | 90 of 90 | 90 |
| Armies above a quarter of their men at 3:00 (average) | 3.25 | 3.24 | 5.73 | 5.37 |
| The army leading at 3:00 wins | 46.3% | 74.7% | 47.7% | 68.9% |
| The leader at half time wins (`sum.mjs`) | 38 of 79, 48.1% | 51 of 79, 64.6% | 51 of 90, 56.7% | 58 of 90, 64.4% |
| Fog longer than no fog (pairs) | 47 of 80 | | 88 of 90 | |

No start place wins clearly more than another (each place's range is about +/-9 points). The fog makes six-army battles
45% longer: **fault, issue #81**. Seed: six Macedonians, `sw` 5, seed 1935947617 (641 s with fog, 342 s without). Without
fog one army is broken by 3:00 and the rest fall one after another; with fog every army fights only its two neighbours
(the far armies are out of sight), all six still had 47-56% of their men fighting at 3:00, and from 225 s to about 525 s the last
four armies stand as two pairs of three phalanxes locked front to front, losing under half a man a second, with no unit
free to take a flank. With the 8-minute clock most of these battles would end by the clock.

### Looking for faults the fog reveals

- **`scout` hardly runs in these battles.** In both field sizes the armies see an enemy from the start (the first man
  falls at 7-9 s, at the same moment with fog as without, in all 840 team pairs; in 75 river battles about 29 s, as the
  computer holds its bank for the first 90 s). Counted by wrapping `scout` in 20 fog battles of the 2 v 2 list (every 7th job from job 1): 12 had no
  call, the other 8 had 1 to 30 calls, all in the first 3 s (archers before the enemy is in sight, about 2 s each) or a single
  call in the battle's last moment; in the six-army battle above, none.
- No army stood idle or wandered until the fog lifted: no army in any run had every man still fighting at 3:00 (all
  2,124 army records with fog in 2 v 2, 320 of four, 540 of six), and no army ended any battle without losing a man.
- `pickMain` (D8) counts only the units its team sees: in six fog battles of six armies it picked a neighbour 388 times
  and no main enemy 216 times before 3:00 (without fog 271 and 361), so the turn on the leader waits for the fog to lift
  (noted in #81).
- **Fault found and fixed in `scout`: both sides march away from each other until the fog lifts.** 3 v 3 on the large
  field (`make.mjs rr --size 3 --rounds 1 --seed 25 --x 3`, job 27): India against the Vikings on the plain, seed
  1937484877. At 2:15 one Indian army and two Viking armies are left, 1,100 to 2,200 apart and out of sight. `fogMem` still
  held the last places of the enemy units that had broken and were running for their own edge (and the deployment points
  of armies with nothing left), so every unit of both sides `scout`ed after those: the Vikings marched south after the
  fleeing Indians, the Indians north after the fleeing Vikings, 700 map units each way, and the first blow came at 3:45,
  after the fog lifted (a Viking jarl's guard scouted without a break from 139 to 180 s, the longest of 30 scouting units).
  Fix (in `scout` only): skip a remembered place whose unit is routing, and an army's deployment point once that army has
  nothing standing; when nothing is left, march on the nearest enemy army's present centre (as `updateSight` already does
  when the memory is empty). The same battle now meets at 2:45 and ends at 245 s instead of 286, same winner. Found by
  counting `scout` calls in 10 jobs of 3 v 3 and 5 of 4 v 4 (the other 14 scouted only in their first 7 s, or not at all).
- The one other fault found is #81 (the computer's play in all against all, not `scout`).

### After the `scout` fix

Same job lists, game with the fix (commit after 7588ca9 on this branch); "before" is the fog column above.

| Run | Battles changed | Winner changed | Result with the fix |
|---|---|---|---|
| 2 v 2 with fog | 185 of 840 | 28 | Sparta 56.7%, Rome 56.2, India 54.8, Persia 51.0, Vikings 48.6, Athens 46.2, Qin 44.8, Macedon 41.9 (each +/-6.5); average 211 s (was 216), longest 448 (was 469), 529 still on at 3:00 (was 531); team leading at 3:00 wins 86.2% (was 81.9; no fog 86.5); same winner as without fog in 699 of 840 (was 681) |
| 3 v 3 with fog (`rr --size 3 --rounds 1`, 56 battles, a sample only) | 8 of 56 | 0 | job 27 286 to 245 s, job 39 263 to 243 s; average 263 s (was 264), median 248 (was 263) |
| Four armies with fog | 0 of 80 | 0 | unchanged |
| Six armies with fog | 2 of 90 | 1 | average 535 s (was 537), 70 of 90 past 8:00 (was 71), places 20 / 14 / 13 / 13 / 17 / 13: #81 is untouched by this fix |

With the fix every nation is inside 40-60% with fog in 2 v 2 (Macedon lowest at 41.9%, range 35.4-48.7). Paired with
the same seeds without fog, the fog now moves Athens +8.6 +/- 5.3 and Qin -7.1 +/- 5.7 points; every other nation less
than 3.5 points (Sparta +3.3 +/- 6.2, India -1.4 +/- 4.3).

| Run | Result |
|---|---|
| CRLF check of the game file | 5,812 lines, all CRLF |
| `node tests/build-check.mjs` | all build checks passed |
| `node tests/unit-build.mjs` | all 53 build tests passed |
| `npm run test:unit` | 57 checks passed, 0 failed |
| `node tests/t1.mjs 1.1` | all passed: Classic identical to `classic.html` (13 s before the fix, 15 s after) |
| `node tests/scenarios.mjs`, then `--update`, then again | 33 of 40 unchanged; 7 fog battles changed, every one with the same winner: `ping-2v2-attack-fog` (266.7 to 254.0 s; the ping checks still pass), `ffa-clock-01` (246.9 to 247.6), `-04` (352.7 to 320.7), `-07` (350.0 to 336.5), `-16` (346.1 to 302.2), `-19` (414.6 to 397.6), `ffa-6-idle-army` (317.2 to 292.2; the idle army still loses). Stored with `--update` on purpose; then all 40 pass |
| `npm run test:relay-unit` | all 121 checks passed |
| `PERF_REPORT_ONLY=1 npm run coverage -- --quick` | **gate failed, because no browser is installed in this session** (not installed on purpose: the session's rules): build-check, unit-build, unit, relay unit, T1.1 and T1.4, scenarios (40 pass) and T2 short all passed; `e2e chromium` and `online duel` could not start a browser, so the game script counted only 48.6% (Node reports alone; floor 89.6%) and overall 53.2%. The gate has to be run again where Chromium is installed |
| Not run | browser suites (no browsers installed). GitHub Actions is off, so these session runs stand in for the GitHub checks |

## All against all with fog: lanes kept while the fog lasts (issue 81), 14 Dec 2026, branch issue-81-ffa-fog-length on 41f4f68

Cloud session (Linux, 4 cores shared with another builder's browser tests), Node 22, balance runs on 2 worker threads at
most. Before = `origin/main` at 73e3c03 (`--game` with a copy of its game file); after = 41f4f68. The issue's job lists,
six Macedonian armies on Crossroads, objectives off (12-minute clock), 90 battles each, 15 from every start place:

```sh
node tests/balance/make.mjs ffa --armies 6 --rounds 15 --seed 25 --x 3   # with fog; --x 1 without
node tests/balance/make.mjs ffa --armies 7 --rounds 3  --seed 81 --x 3   # seven armies, 21 battles (a check, not in the issue)
node tests/balance/run.mjs <jobs> --out <results> --workers 2 [--game main.html]
```

**What made the length.** Without fog an infantry unit whose lane (450 to either side) holds no nearer enemy marches on
one across the field, through the centre (each army's centre phalanx went for the army opposite, 1,500 away): the middle
fills with fights of three and more armies, some armies break early (0.60 per battle under a quarter of their men at
3:00) and the rest fall one after another. With fog it sees nobody across the field, so it turns on a neighbour: every
army fights only its two neighbours, all wear evenly (0.27 per battle under a quarter at 3:00, 366 men standing per army
against 324), and the last four armies are left with three phalanxes each, which fight front to front at about half a
man a second (phalanx `def` 0.45) for four minutes or more. Seed 1935947617: 641 s with fog, 342 without. Probes on the
first 30 battles (fog 522 s, no fog 375): the fog lifting at 1:30 gave 552 s and at 0:30 542 s (so the first half
minute decides the shape; lifting at 0:00 reproduces the battle without fog exactly), free infantry going for enemies
already locked with a third army after 3:00 499 s (all 90), the same for every computer target with fog 511-513 s,
preferring the weakest army 553-566 s. Marching ahead in the lane: 368 s.

**The change** (`laneAhead`, only `KIND === 'ffa'` while `fogLive()`): an infantry unit with no enemy seen in its lane
marches 400 ahead in it (facing its army's way) instead of turning on the nearest enemy elsewhere, as long as that point
is 200 or more inside the field; it takes a target in its lane once it sees one. Classic, team battles and all battles
without fog are unchanged (12 of the no-fog jobs replayed: identical lines).

| Six armies, 90 battles | With fog, before | Without fog | With fog, after |
|---|---|---|---|
| Average length (median, longest) | 535 s (542, 688) | 370 s (366, 463) | **369 s (368, 477)**, 0.998 of without fog |
| Past 8:00 | 70 of 90 | 0 | **0** |
| Longer than the same battle without fog | 87 of 90 | | 38 of 90 |
| Wins by place 0 / 1 / 2 / 3 / 4 / 5 | 20 / 14 / 13 / 13 / 17 / 13 | 17 / 17 / 19 / 14 / 10 / 13 | 12 / 19 / 11 / 12 / 16 / 20 |
| 95% range of each place's rate | 14.9-31.8, 9.5-24.4, 8.6-23.2, 8.6-23.2, 12.1-28.2, 8.6-23.2 | 12.1-28.2, 12.1-28.2, 14.0-30.6, 9.5-24.4, 6.1-19.3, 8.6-23.2 | 7.8-21.9, 14.0-30.6, 7.0-20.6, 7.8-21.9, 11.2-26.9, 14.9-31.8 |
| Men still fighting per army at 3:00 (average; lowest, highest army) | 366 (245, 438) | 324 (144, 451) | 338 (180, 450) |
| Armies under a quarter at 3:00, per battle | 0.27 | 0.60 | 0.40 |
| Leader at half time wins | 57.8% | 64.4% | 58.9% |

Start places: every place's range after the change contains the even 16.7%, and the six counts against an even split
give chi-square 5.1 on 5 degrees of freedom (p about 0.4; before with fog 2.8, without fog 3.6). Against the ranges of
the runs without the change, place 0 (13.3%) is just under the before-with-fog range (14.9-31.8) and place 2 (12.2%) just
under the without-fog range (14.0-30.6); each other place is inside both. 90 battles give about +/-9 points a place, so a
second set was played with fog, before and after (`--seed 26`, 90 battles each): 546 s (median 550, 75 past 8:00) before,
383 s (383, 1 past 8:00, longest 486) after; places after 15 / 9 / 12 / 19 / 23 / 12. Both sets pooled (180 battles a
place): before 18.3 / 17.8 / 13.3 / 16.1 / 18.9 / 15.6% (95% ranges 13.4-24.6, 12.9-24.0, 9.1-19.1, 11.5-22.2, 13.8-25.2,
11.0-21.6), after 15.0 / 15.6 / 12.8 / 17.2 / 21.7 / 17.8%: every place after the change inside its range before it.

Seven armies with fog (21 battles, seed 81): 637 s (median 635, longest 720, 20 of 21 past 8:00) before, 405 s (420,
473, none past 8:00) after.

| Command (in `site/`) | Result |
|---|---|
| CRLF check | 5,826 lines, 5,826 ending in CRLF |
| `node tests/build-check.mjs` | all build checks passed |
| `node tests/unit-build.mjs` | all 53 build tests passed |
| `npm run test:unit` | 60 checks passed (new group `laneAhead`, 3 checks: the point ahead and facing; edge, fog lifted, no fog and team battle give false; `aiThink` with every enemy in the lane hidden marches ahead with no target, and takes one without fog) |
| `node tests/t1.mjs 1.1` | all passed: Classic identical to `classic.html` |
| `npm run test:relay-unit` | all 121 checks passed |
| `node tests/scenarios.mjs --workers=2`, then `--update`, then again | 33 of 40 unchanged; the 7 all-against-all battles with fog changed: `ffa-7-crossroads-fog` (winner 4 to 0, 317.0 to 535.6 s), `ffa-clock-01` (247.6 to 259.3), `-04` (winner 5 to 1, 320.7 to 350.1), `-07` (336.5 to 348.0), `-16` (302.2 to 358.7), `-19` (winner 1 to 0, 397.6 to 298.0), `ffa-6-idle-army` (winner 1 to 2, 292.2 to 437.7; the idle army still loses). Single seeds move both ways; the 90- and 21-battle runs above are the measure. Stored with `--update` on purpose; then all 40 pass |
| `npm run coverage -- --quick` (with the session's Playwright Chromium) | **gate passed**: game script 89.7% (7 Node / 19 browser reports), relay 100%, stand-in 100%, build 97.4%, overall 90.6%. Two timing checks failed on the shared machine (another builder's browser tests ran at the same time), both reported only under `PERF_REPORT_ONLY=1`, and neither touches the computer's play: e2e T6.3 "camera speed the same at every rate (599 / 604 / 694)" and online duel T4.2 "largest move between frames 8 times top speed" (a Classic duel) |
| Not run | the other browser suites; GitHub Actions is off, so these session runs stand in for the GitHub checks |

## e2e `tablet`: order bar check flaky at 1024 x 768 (issue 83), 14 Dec 2026, branch issue-83-tablet-flake on 73e3c03

Cloud session (Linux, 4 cores shared with another builder's balance runs), Playwright 1.65.2 with the installed Chromium (headless shell 1243 linked under the 1255 name); Firefox and WebKit are not installed, so Chromium only. Actions is off: these session runs stand in for the GitHub checks.

Cause: the tablet group selects a unit by tap, then waited until `#orders` was not hidden and counted its buttons. With abilities on (the group turns them on for the King's button), `updateHud` already shows the bar before any selection, holding only the King's ability button; the unit orders (Charge, Run, Hold, Formation, Halt, Order) appear at the HUD's next refresh, which `frame` runs only every 0.15 s. So the wait passed at once, and when the page's frames lagged (a loaded machine) the count ran before that refresh: 4 buttons (Concede, Keys, Sound and the ability), read as "the order bar's 1 buttons". The game's layout was never at fault. Fix: the test now waits until the bar is shown and its Charge button is no longer hidden (the state the check is about); the check itself is unchanged (at least 9 buttons, each at least 44 px and reached by a tap).

| Run | Result |
|---|---|
| `e2e.mjs tablet`, before the fix, unloaded and 3 times with 6 busy loops on the 4 cores | all pass (the race was not hit) |
| `e2e.mjs tablet`, before the fix, with a temporary probe (not committed): bar state read just before the tap, then `hudT = 1` (the next HUD refresh 1 s late, as on a lagging page) | before the tap: bar shown, only `ability` visible; FAIL "battle: the order bar's 1 buttons" at both 800 x 1100 and 1024 x 768 (the issue's exact message) |
| the same probe after the fix | pass at both sizes, 7 order-bar buttons |
| `PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs --browsers=chromium --port=8890`, five full runs in a row | all five pass, every check (147 per run, of which 3 to 5 speed targets T3.1 to T3.3 and T6.3 missed and reported only); 246, 244, 250, 252, 250 s; the tablet order-bar check found 7 buttons at both sizes every time |
| CRLF of `gaugamela-poc/index.html` (unchanged) | 5,812 of 5,812 lines end in CRLF |
| `node tests/build-check.mjs`, `node tests/unit-build.mjs`, `npm run test:unit`, `node tests/t1.mjs 1.1`, `npm run test:relay-unit` | all build checks; 53 build tests; 57 unit checks; Classic 6 of 6 identical (21 s); 121 relay and stand-in checks |
| `PERF_REPORT_ONLY=1 xvfb-run -a npm run coverage -- --quick` | gate passed: game 89.8% (3,776 of 4,206), relay 100%, stand-in 100%, build 97.4%, overall 90.6% (4,194 of 4,627) |
| Not run | `npm run test:scenarios` (game file unchanged); Firefox and WebKit (not installed) |

## Balance cases never measured with the final values (issue 24), 14 Dec 2026, branch issue-24-balance-cases on bf2119d

Report only: no balance value changed (the game file is untouched). Every battle computer against computer through
`site/tests/balance/` (`make.mjs`, `run.mjs`, `sum.mjs`), the game's own `buildArmies`, `defaultSpec`, `NK` and
`PRESET_N`, Historical picks, abilities on, objectives, fog and flood off, 1/30 s steps, 3 worker threads on a 4-core
Linux session. New makers (issue 24): `rr --against M` (uneven teams, ends swapped every other battle), `bots --level`
(the friends as unhandicapped `'peer'` armies, the computer as `'ai'` at its level with its budget factor `bud`),
`ffamix --armies N` (all against all with different nations, each nation equally often, the start circle turned one
place per battle). The existing makers write byte-identical job lists (four lists compared with the makers of
`bf2119d`) and the runner byte-identical result lines (8 battles of `rr --size 2 --seed 4242` and `ffa --armies 3`,
old against new `run.mjs`/`lib.mjs`, `cmp` equal).

The counts are smaller than December's so that every case fits one sprint (1,536 battles in 24 minutes, then 168 more 4 v 4 battles in 3); with 28 to
42 battles a nation a rate's 95% range is about +/-15 points, so only large gaps are read as misses. Seeds and commands:

```sh
node tests/balance/make.mjs bots --size 2 --level major   --rounds 2 --seed 241 --out botsM.jsonl   # 112
node tests/balance/make.mjs bots --size 2 --level general --rounds 2 --seed 242 --out botsG.jsonl   # 112
node tests/balance/make.mjs ffamix --armies 3 --count 240 --seed 243 --out f3.jsonl                 # 240
node tests/balance/make.mjs rr --size 2 --against 1 --rounds 3 --seed 244 --out u21.jsonl           # 168
node tests/balance/make.mjs rr --size 3 --against 2 --rounds 3 --seed 245 --out u32.jsonl           # 168
node tests/balance/make.mjs rr --size 4 --against 3 --rounds 3 --seed 246 --out u43.jsonl           # 168
node tests/balance/make.mjs ffamix --armies 4 --count 240 --seed 247 --out f4.jsonl                 # 240
node tests/balance/make.mjs ffamix --armies 6 --count 160 --seed 248 --out f6.jsonl                 # 160
node tests/balance/make.mjs rr --size 4 --rounds 3 --seed 249 --out rr4.jsonl                       # 168
node tests/balance/run.mjs <list> --out <results> --workers 3; node tests/balance/sum.mjs <results>
```

No battle failed, none was a draw, none ran to the time limit.

### Summary against the targets

| Case | Battles | Result | Target | Verdict |
|---|---|---|---|---|
| Friends vs computer 2 v 2, Major | 112 | friends win 72.3% (95% 63.4-79.8) | beat Major (Dec: 7 of 8) | met |
| Friends vs computer 2 v 2, General | 112 | friends win 6.3% (3.1-12.3) | lose to General (Dec: 1 of 8 won) | met |
| Uneven 2 v 1 | 168 | smaller team 36.3% (29.4-43.8) | 40-60% | missed (just) |
| Uneven 3 v 2 | 168 | smaller team 38.7% (31.7-46.2) | 40-60% | missed (just) |
| Uneven 4 v 3 | 168 | smaller team 15.5% (10.8-21.7) | 40-60% | clearly missed |
| All against all of 3, by nation | 240 (90 a nation) | 1.1% to 57.8% (chance 33.3) | each nation near chance | clearly missed |
| All against all of 4, by nation | 240 (120 a nation) | 4.2% to 44.2% (chance 25.0) | each nation near chance | clearly missed |
| All against all of 6, by nation | 160 (120 a nation) | 2.5% to 53.3% (chance 16.7) | each nation near chance | clearly missed |
| 4 v 4 round-robin | 336 (84 a nation) | 34.5% to 66.7% | 43-57% | missed (as in December: 42-61) |

Start places are even everywhere (all against all 24.6-25.8% of four, 15.6-18.8% of six, 30.4-35.4% of three; team
battles south/north 44-56%, Friends vs computer always has the friends south).

### Friends vs computer (2 friends of one nation against 2 computer armies of another, every ordered pair, 3 fields)

Friends' win rate by the friends' nation (14 battles each):

| Level | All | Persia | India | Rome | Vikings | Athens | Qin | Sparta | Macedon |
|---|---|---|---|---|---|---|---|---|---|
| Major (computer 1,626 men on average, same as the friends) | 72.3% | 86 | 86 | 79 | 79 | 71 | 71 | 64 | 43 |
| General (computer 1,925 men, `bud` 1.2) | 6.3% | 7 | 0 | 0 | 7 | 7 | 0 | 7 | 21 |

The December result was 7 of 8 against Major and 1 of 8 against General; these runs agree. Unhandicapped stand-ins are
the computer itself without the level's damage, morale and think, so a person who outplays the computer should do
better than these figures.

### Uneven teams (same-nation teams, every ordered pair, 3 rounds, 3 fields)

The smaller team's win rate, all battles and by the smaller team's nation (21 battles each):

| Case | All | By the smaller team's nation |
|---|---|---|
| 2 v 1 | 36.3% | Vikings 86, Rome 52, Qin 38, Sparta 33, Athens 29, Persia 24, Macedon 24, India 5 |
| 3 v 2 | 38.7% | Persia 86, Athens 62, Rome 62, India 43, Vikings 29, Macedon 14, Sparta 10, Qin 5 |
| 4 v 3 | 15.5% | Rome 48, Vikings 29, Qin 19, Sparta 19, Persia 10, Athens 0, India 0, Macedon 0 |

The team-size equalising in `buildArmies` (a smaller team's armies get `big / size` more budget and cap) leaves the
smaller team short, most at 4 v 3 (seven armies, the large field, `NK[8]`, caps of 7 to 9 units binding). The
equalising is code, not an `NK`/`PRESET_N` value, so it is outside this issue's files: left for the next agent.

### All against all by nation (Crossroads, mixed nations)

| Nation | 3 armies (90 each) | 4 armies (120 each) | 6 armies (120 each) |
|---|---|---|---|
| chance alone | 33.3 | 25.0 | 16.7 |
| Vikings | 57.8% | 27.5% | 53.3% |
| Macedon | 56.7 | 44.2 | 18.3 |
| Sparta | 52.2 | 35.0 | 10.0 |
| Athens | 46.7 | 35.0 | 18.3 |
| Rome | 31.1 | 26.7 | 24.2 |
| Persia | 14.4 | 4.2 | 2.5 |
| Qin | 6.7 | 17.5 | 3.3 |
| India | 1.1 | 10.0 | 3.3 |

Average length 3.9, 4.6 and 5.8 minutes; the army leading at half time won 65.5%, 60.5% and 60.4%. The three nations
whose armies lean on archers, crossbows and chariots (Persia, Qin, India) win far below chance in every size, and the
Vikings (most men: 1,152 a three-army share against India's 690) far above at three and six. `NK` was tuned on team
battles; all against all shares `NK[4]`, `NK[6]`, `NK[8]` with 2 v 2, 3 v 3 and 4 v 4, so no value can be moved for
all against all without moving a team size. A fix needs either a separate correction for all against all (code in
`nkOf`/`buildArmies`) or changes to the computer's play there; left for the next agent.

### 4 v 4 again (same-nation round-robin, two runs of 3 rounds: seeds 249 and 250, 336 battles, 84 a nation)

| Nation | Seed 249 (42) | Seed 250 (42) | Pooled (84) | 95% range | Dec 2026 |
|---|---|---|---|---|---|
| Rome | 69.0% | 64.3 | 66.7 | 56.1-75.8 | 60 |
| India | 66.7 | 61.9 | 64.3 | 53.6-73.7 | 61 |
| Qin | 52.4 | 57.1 | 54.8 | 44.1-65.0 | 60 |
| Macedon | 47.6 | 47.6 | 47.6 | 37.3-58.2 | 47 |
| Athens | 38.1 | 54.8 | 46.4 | 36.2-57.0 | 42 |
| Persia | 45.2 | 42.9 | 44.0 | 33.9-54.7 | 44 |
| Vikings | 42.9 | 40.5 | 41.7 | 31.7-52.3 | 43 |
| Sparta | 38.1 | 31.0 | 34.5 | 25.2-45.2 | 44 |

Same shape as December (Rome and India high, Sparta low). Rome's and India's ranges lie wholly above 50 and Sparta's
wholly below; Rome, India, Sparta and the Vikings (41.7) miss 43-57%.

### Why no value was changed

Every clear miss either sits in code outside `NK`/`PRESET_N` (the uneven-team equalising) or in a value shared with
a team size that is in range (all against all uses the team battles' `NK` keys). 4 v 4 could be tuned through `NK[8]`
alone (only seven- or eight-army battles use it, which includes 4 v 3 and all against all of seven or eight), but a
screening plus a confirming round-robin at the December size (672 battles), and the browser suites a game change needs, did not fit before this sprint's deadline.

## All against all: its own nation correction (issue 88), 15 Dec 2026, branch issue-88-ffa-correction on 926f3ee

All against all no longer uses the team battles' `NK`: `buildArmies` takes `nkfOf(fac, n)` when `L.kind === 'ffa'`,
from the new table `NKF` (keys 3, 4, 6 for five or six armies, 8 for seven or eight). `NKF[8]` is a frozen copy of
`NK[8]` as it stood on 14 Dec 2026, so all against all of seven or eight plays exactly as before and the `NK[8]` tuning
of #24 (another branch) cannot reach it; `NK` itself is untouched, so team battles cannot change.

**Team battles unchanged.** The armies (budget share, cap, King or lieutenant, Historical composition) of every job of
seeded lists were compared between the game of `origin/main` and the new one: 2 v 2 round-robin 1,120 jobs, 3 v 3 840,
4 v 4 672, mixed 3 v 3 and 4 v 4 400 each, Friends vs computer 3 v 3 at General 56, uneven 4 v 3 56, all against all
of 7 and of 8 40 each: all identical (all against all of 3: 40 of 40 different, as meant). 14 battles (four 2 v 2,
three 3 v 3, three 4 v 4, two Friends vs computer, two all against all of 7) played with both files gave
byte-identical result lines (`cmp`). Unit checks (`npm run test:unit`, group armies) pin `NKF[8]`, the armies NKF
gives at 3, 4, 6 and 8 armies, that team battles still use `nkOf`, and that changing `NK` does not move any army of
all against all.

**Method.** Computer only, `make.mjs ffamix` (each battle a different set of nations from a shuffled bag, the start
circle turned one place per battle), abilities on, objectives, fog and flood off, 2 worker threads on a 4-core
session shared with another agent. Four rounds of values, each played on fresh seeds; the values of each size were
then taken from the round whose result was nearest the target, and **the table below is that round's own run** (a
size's battles depend only on its own `NKF` key, so the run of round 3 is the confirmation for three armies, round 4
for four and six). Target: each nation within chance +/- 8 points. With 45-60 battles a nation the 95% range of one
rate is +/- 10 to 14 points, so even a perfectly fair set of values would show some nations outside +/- 8 in a run
this size; the ranges are given for that reason.

```sh
node tests/balance/make.mjs ffamix --armies 3 --count 120 --seed 901 --out c3.jsonl   # round 3 (final for three)
node tests/balance/make.mjs ffamix --armies 4 --count 120 --seed 912 --out d4.jsonl   # round 4 (final for four)
node tests/balance/make.mjs ffamix --armies 6 --count 80  --seed 913 --out d6.jsonl   # round 4 (final for six)
node tests/balance/run.mjs <list> --out <results> --workers 2; node tests/balance/sum.mjs <results>
```

Final values (`NKF`; the team values `NK[4]` / `NK[6]` were the starting point):

| Armies | Macedon | Persia | Athens | India | Qin | Sparta | Rome | Vikings |
|---|---|---|---|---|---|---|---|---|
| 3 | 0.98 | 1.45 | 0.79 | 1.47 | 1.25 | 0.84 | 1.01 | 0.84 |
| 4 | 1.08 | 1.30 | 0.78 | 1.48 | 1.36 | 0.78 | 0.98 | 0.83 |
| 5-6 | 1.08 | 1.58 | 1.00 | 1.43 | 1.40 | 0.94 | 1.12 | 0.88 |
| 7-8 (= `NK[8]` of 14 Dec) | 1.05 | 1.09 | 0.86 | 0.94 | 1.10 | 0.96 | 0.96 | 0.88 |

### Results with the final values (win rate, 95% Wilson range; issue 24's figure with the team values beside it)

| Nation | 3 armies (120 battles, 45 each; chance 33.3) | was | 4 armies (120, 60 each; chance 25.0) | was | 6 armies (80, 60 each; chance 16.7) | was |
|---|---|---|---|---|---|---|
| Macedon | 40.0% (27.0-54.5) | 56.7 | **36.7%** (25.6-49.3) | 44.2 | 21.7% (13.1-33.6) | 18.3 |
| Persia | **24.4** (14.2-38.7) | 14.4 | 21.7 (13.1-33.6) | 4.2 | **25.0** (15.8-37.2) | 2.5 |
| Athens | **42.2** (29.0-56.7) | 46.7 | **33.3** (22.7-45.9) | 35.0 | **8.3** (3.6-18.1) | 18.3 |
| India | **15.6** (7.7-28.8) | 1.1 | **10.0** (4.7-20.1) | 10.0 | 13.3 (6.9-24.2) | 3.3 |
| Qin | **24.4** (14.2-38.7) | 6.7 | **15.0** (8.1-26.1) | 17.5 | 18.3 (10.6-29.9) | 3.3 |
| Sparta | **48.9** (35.0-63.0) | 52.2 | 25.0 (15.8-37.2) | 35.0 | 13.3 (6.9-24.2) | 10.0 |
| Rome | 33.3 (21.4-47.9) | 31.1 | 30.0 (19.9-42.5) | 26.7 | 21.7 (13.1-33.6) | 24.2 |
| Vikings | 37.8 (25.1-52.4) | 57.8 | 28.3 (18.5-40.8) | 27.5 | 11.7 (5.8-22.2) | 53.3 |
| Spread (lowest to highest) | 15.6-48.9 | 1.1-57.8 | 10.0-36.7 | 4.2-44.2 | 8.3-25.0 | 2.5-53.3 |
| Largest gap from chance | 17.8 | 32.2 | 15.0 | 20.8 | 8.3 | 36.6 |

Bold: more than 8 points from chance. **Six armies was near the target in this tuning run** (every nation 8.3-25.0
against 16.7; Athens -8.4 and Persia +8.3 the only two past 8), but a fresh-seed run did not confirm it (below).
**Three and four armies do not yet** reach it: much better than before (largest gap 32.2 to 17.8 and 20.8 to 15.0), but at three armies five nations are more than 8 points off (India
15.6, Persia and Qin 24.4, Athens 42.2, Sparta 48.9) and at four four of them (India 10.0, Qin 15.0, Athens 33.3,
Macedon 36.7).
No battle failed, none was a draw, none ran to the time limit; start places stay even (three: 30.0-35.8%, four:
17.5-29.2%, six: 13.8-21.3%); average length 4.0, 4.7 and 5.3 minutes.

### Fresh-seed check by the reviewer (same final values, 15 Dec 2026)

The independent review of PR #90 played new seeded `make.mjs ffamix` lists with the final values:

| Armies | Seed | Battles | Lowest to highest | Largest gap from chance | Tuning run | Before (#24) |
|---|---|---|---|---|---|---|
| 3 | 4242 | 120 | India 8.9% to Macedon and Sparta 51.1% (chance 33.3) | 24.4 | 17.8 | 32.2 |
| 4 | 4343 | 120 | India 10.0% to Macedon 41.7% (chance 25.0) | 16.7 | 15.0 | 20.8 |
| 6 | 4444 | 80 | 10.0% to Macedon 31.7% (chance 16.7) | 15.0 | 8.3 | 36.6 |

So the +/- 8 target is **not confirmed at any size**: six armies was near it in the tuning run only. Every size is
still far better than with the team values (largest gaps 24.4 / 16.7 / 15.0 against 32.2 / 20.8 / 36.6). Macedon
comes out high in all three fresh runs and India low at three and four armies. Next: tune on, then confirm with about
200 battles a nation per size.

### The rounds (for the next agent)

| Round | Values (3 / 4 / 6 armies) | 3 armies: largest gap | 4 armies | 6 armies |
|---|---|---|---|---|
| 1 (seeds 881-883, 96 / 96 / 64 battles) | first guess from issue 24's rates | 30.6 (India 5.6, Athens 63.9) | 22.9 (India 2.1, Sparta 47.9) | 22.9 (Persia 0.0, Vikings 39.6) |
| 2 (891-893, 120 / 120 / 80) | second | 28.9 (Sparta 62.2, India 6.7) | 15.0 (Vikings 40.0, India 15.0) | 18.3 (India 35.0, Rome 6.7) |
| 3 (901-903, 120 / 120 / 80) | third; **final for 3** | **17.8** (Sparta 48.9, India 15.6) | 16.7 (Rome 41.7, Qin 11.7) | 10.0 (Macedon 26.7, Rome and India 8.3) |
| 4 (911-913, 120 / 120 / 80) | fourth; **final for 4 and 6** | 22.2 (Macedon 51.1, India 11.1) | **15.0** (India 10.0, Macedon 36.7) | **8.3** (Persia 25.0, Athens 8.3) |

What was learned:

- Men count decides much of all against all: at six armies the Vikings won 39.6% with 612 men and 11.7% with 516,
  India 4.2% with 636 and 35.0% with 852 (its army changes in steps of an elephant, 150 points, or an infantry unit).
  The archer, crossbow and chariot nations need far more budget than in team battles (Persia 1.30-1.58 against
  1.09-1.13 in `NK`).
- **India at three armies hardly responds to budget**: 1.12 gave 5.6%, 1.40 gave 6.7%, 1.47 15.6%, 1.56 11.1%
  (each 45 battles). Its armies grow by a third and fourth elephant there; budget alone may not fix it, and a
  different pick for India at three armies (a `PRESET_N`-like entry for all against all) is the next thing to try.
- A run of 60 battles a nation cannot show +/- 8 for all eight nations even when the values are right; confirming
  the target needs about 200 battles a nation per size (1,600 battles at four armies, roughly an hour on 2 threads).

## All against all: India's own pick (issue 88, second step), 15 Dec 2026, branch issue-88-ffa-india on 865d576 (game change 3e56fb8)

India stayed lowest at three and four armies after the first step (15.6% and 10.0%), and a larger budget hardly moved
it. The reason is its pick, not its budget: the Historical pick's chariots (two at three armies, two at four) charge
alone and die, and every chariot bought is a unit of swordsmen less. New: `PRESET_F` (keyed like `NKF`: 3 and 4), read
by `presetFor` only for armies of all against all (`buildArmies` sets the new army field `nf` = the `NKF` key only when
`L.kind === 'ffa'`). India fields **3-7-4-3-1** at three armies and **3-6-3-2-0** at four (elephants, swordsmen,
longbowmen, cavalry, chariots); `NKF` india 1.47 to **1.42** (three) and 1.48 to **1.31** (four) puts its budget (1,386
and 1,132) just above the pick's cost (1,360 and 1,115), so `presetFor` fields it as written. Five to eight armies,
every other nation's pick, `NK`, `PRESET_N`, team battles and Classic unchanged.

**Screening** (forced compositions with `make.mjs ffamix --force india=...`, only the battles with India kept, 40-41
each, so +/- 15 points; the other nations' armies as in the game):

| Armies | India's army | India won | Seed |
|---|---|---|---|
| 3 | 3-7-4-3-2 (the game's before) | 7.3% | 5202 |
| 3 | 5-6-3-2-0 | 7.3% | 5202 |
| 3 | 4-6-4-3-0 | 48.8% | 5202 |
| 3 | 3-8-5-3-0 | 58.5% | 5202 |
| 3 | 2-10-5-2-1 | 58.5% | 5202 |
| 3 | 3-9-4-3-0 | 80.5% | 5202 |
| 3 | 3-7-4-3-0 | 63.4% | 5303 |
| 3 | 3-8-4-3-0 | 70.7% | 5303 |
| 3 | 2-9-4-3-0 | 87.8% | 5303 |
| 3 | **3-7-4-3-1** (chosen) | 31.7% | 5303 |
| 4 | 3-8-3-2-0 | 42.5% | 5404 |
| 4 | 3-7-3-2-0 | 37.5% | 5404 |
| 4 | 2-8-4-2-0 | 55.0% | 5404 |
| 4 | **3-6-3-2-0** (chosen) | 30.0% | 5404 |

Two chariots swapped for two units of swordsmen took India from 7% to 81% at three armies; one chariot of the pick
is worth about 30 points there.

**Confirmation** on fresh seeds (`ffamix`, the game file as committed, 2 worker threads, machine shared with another
builder):

```sh
node tests/balance/make.mjs ffamix --armies 3 --count 540 --seed 8803 --out c3.jsonl
node tests/balance/make.mjs ffamix --armies 4 --count 240 --seed 8804 --out c4.jsonl   # first 160 jobs played
node tests/balance/run.mjs <list> --out <results> --workers 2; node tests/balance/sum.mjs <results>
```

| Nation | 3 armies (540 battles, 202-203 each; chance 33.3) | first step | 4 armies (160 battles, 80 each; chance 25.0) | first step |
|---|---|---|---|---|
| Macedon | **53.0%** (46.1-59.7) | 40.0 | **42.5%** (32.3-53.4) | 36.7 |
| Persia | **18.2** (13.5-24.1) | 24.4 | 17.5 (10.7-27.3) | 21.7 |
| Athens | **25.2** (19.8-31.7) | 42.2 | 31.3 (22.2-42.1) | 33.3 |
| India | 27.1 (21.4-33.6) | 15.6 | **33.8** (24.3-44.6) | 10.0 |
| Qin | 28.1 (22.3-34.6) | 24.4 | **7.5** (3.5-15.4) | 15.0 |
| Sparta | **53.5** (46.6-60.2) | 48.9 | 20.0 (12.7-30.0) | 25.0 |
| Rome | **21.8** (16.6-28.0) | 33.3 | 25.0 (16.8-35.5) | 30.0 |
| Vikings | 39.9 (33.4-46.8) | 37.8 | 22.5 (14.7-32.8) | 28.3 |
| Largest gap from chance | 20.2 | 17.8 | 17.5 | 15.0 |

Bold: more than 8 points from chance. **India is now near chance at both sizes** (27.1% against 33.3 at three armies
with 203 battles, inside +/- 8; 33.8% against 25 at four with 80 battles, 8.8 over, range 24.3-44.6; it was 15.6% and
10.0%). **The target is not met for the
other nations**: at three armies Sparta and Macedon win about 53% and Persia 18%, Rome 22%, Athens 25%; at four Macedon
42.5% and Qin 7.5%. These nations' values are the first step's, untouched here; its tuning run (45-60 battles a nation)
read most of them nearer chance, so the gap is partly that run's small samples and partly India's wins taken from
the others (not separated here).
Start places even (three armies 30.6-35.2%, four 20.6-31.3%). Six armies: unchanged by this step (every army
identical); its figures stay those of the first step and the reviewer's run.

**Unchanged elsewhere.** 4,000 seeded random lineups (`same.mjs`, armies as faction, team, `bk`, cap, King, owner and
the fielded pick, `origin/main` against this branch): team 2,000 of 2,000 identical, Friends vs computer 970 of 970,
all against all of 5, 6, 7 and 8 armies 178, 160, 174 and 172 all identical; all against all of 3 and 4 63 of 182 and
73 of 164 different (the lineups with India, and at four the other armies' caps, which share 72 by weight: Macedon's
15 to 16 in the unit check; no other pick changed in the checks).

**Checks** (Linux cloud session, 4 shared cores): CRLF 5,848 of 5,848 lines; `build-check.mjs` passed;
`unit-build.mjs` 53 passed; `npm run test:unit` 63 passed (new check: `PRESET_F` exact, India's armies at 3, 4, 6 and
8 armies, three Indian armies alone, no `nf` and the same picks with `PRESET_F` emptied in five team and Friends vs
computer lineups; the 4-army want line now India 20 3-6-3-2-0 and Macedon cap 16); `t1.mjs 1.1` 6 of 6 identical;
`test:relay-unit` 121 passed; `test:scenarios` 40 of 40 after `--update` (four all-against-all battles with India
rewritten on purpose: `ffa-4-crossroads` winner 0 to 1, 134.0 to 290.2 s; `ffa-clock-02` 2 to 0; `ffa-clock-10`
winner 1 kept, 316.2 to 258.9 s; `ffa-clock-18` 2 to 1; every team, Classic and larger all-against-all battle
unchanged); `e2e.mjs` in window-less Chromium (headless shell 1243 linked as 1255 through `PLAYWRIGHT_BROWSERS_PATH`)
141 passed, the only failures Firefox and WebKit not installed here, 6 speed targets reported only;
`online.mjs ffa7` 17 passed, T4.3 missed under load (reported only); `npm run coverage -- --quick` gate passed:
overall 90.9%, game 90.1%, relay 100%, stand-in 100%, build 97.4%.

Next: the other nations at three and four armies (Sparta and Macedon high, Persia and Rome low at three; Macedon high
and Qin low at four) with `NKF` or picks of their own, each confirmed with about 200 battles a nation; four armies
needs a larger run (80 a nation here).

## 4 v 4: a Spartan step down with the hoplite Macedon, tried, not kept (issue 24), 15 Dec 2026, branch issue-24-sparta-step on 08e9a5d

The step after "4 v 4: Macedon with allied hoplites for the second phalanx" below: with Macedon at **1-1-1-0-1-1-1**
(`PRESET_N[8]` with `NK[8]` macedon 1.00, #102: Macedon 36.3%, Sparta 57.1%, the only two out), a cheaper Spartan army
at 4 v 4. **Not kept: no Spartan army between the steps exists; the nearest step down (without the allied hoplites)
dropped Sparta to 30.4% and left four nations outside 43-57%, against two on `main` and two with the hoplite Macedon
alone. The game file is unchanged.** Linux cloud session, 2 or 3 worker threads on a machine shared with another builder.

**Screening** (`make.mjs rr --size 4 --rounds 2 --vs sparta --seed 2470 --force 'sparta=...'`, 28 battles each, the
same battles for every pick, played with a copy of the game with the hoplite Macedon through `run.mjs --game`; Sparta's
roster order: Spartiates 110, perioikoi 75, helots 40, archers 60, cavalry 75, allied hoplites 70). Sparta's pick today,
1-2-1-1-1-1 (505 points), fields exactly that at every 4 v 4 pairing (budget 522, cap 7 or 8).

| Sparta | Points | What changes | Sparta's rate (28 battles) |
|---|---|---|---|
| 1-2-1-1-1-1 (`main`) | 505 | | 53.6% |
| 1-2-1-1-1-0 | 435 | no allied hoplites | **35.7** |
| 0-3-1-1-1-1 | 470 | a perioikoi unit for the Spartiates | 25.0 |
| 1-1-1-1-1-1 | 430 | a perioikoi less | 10.7 |
| 1-2-0-1-1-1 | 465 | no helots | 3.6 |
| 1-1-2-1-1-1 | 470 | helots for a perioikoi | 57.1 |
| 1-2-2-1-0-1 | 470 | helots for the cavalry | 71.4 |
| 1-2-2-1-1-0 | 475 | helots for the allied hoplites | 75.0 |
| 1-2-2-0-1-1 | 485 | helots for the archers | 7.1 |

Nothing landed between 36 and 54%: one unit less, or the Spartiates traded, costs 18-50 points; a second helot unit
adds 4-21. The archers and the single helot unit decide most (dropping either: 7% and 4%). The nearest step down,
1-2-1-1-1-0, was confirmed.

**Round-robin, the seeds of #95** (`make.mjs rr --size 4 --rounds 6`, seeds 2441 and 2442, 672 battles, 168 a nation).
Only Sparta's 168 battles were played, with the hoplite Macedon copy (it gave Sparta exactly #102's 96 wins and Macedon
#102's 20 losses to Sparta) and with each candidate; the table is #102's table with Sparta's battles replaced. Opposing
armies were fielded identically in every battle. Two forms of the step:

- `PRESET_N[8]` sparta without the hoplites and `NK[8]` sparta 0.96 kept: `presetFor` spends the 87 points left on a
  perioikoi unit more, **1-3-1-1-1-0**, which won 73.8% (Sparta 124 of 168; three nations out: Sparta, Macedon 34.5,
  Athens 41.1). Not the army screened.
- With `NK[8]` sparta **0.85** (budget 462; 0.92 gives 500 and fields a second helot unit, 1-2-2-1-1-0, the 75% army
  above) it fields exactly **1-2-1-1-1-0** in every pairing (cap 6 or 7):

| Nation | `main` (#95) | Hoplite Macedon (#102) | **+ Sparta 1-2-1-1-1-0** (95% range) |
|---|---|---|---|
| Vikings | 54.2% | 56.5 | **63.7** (56.2-70.6) |
| Persia | 53.6 | 56.5 | **60.1** (52.6-67.2) |
| India | 48.2 | 51.2 | 53.6 (46.0-60.9) |
| Rome | 41.1 | 48.2 | 53.0 (45.4-60.4) |
| Qin | 45.8 | 50.0 | 50.6 (43.1-58.1) |
| Athens | 43.5 | 44.0 | 45.8 (38.5-53.4) |
| Macedon | 63.7 | 36.3 | **42.9** (35.6-50.4; 72 of 168, 0.1 under the line) |
| Sparta | 50.0 | 57.1 | **30.4** (23.9-37.7) |
| Outside 43-57 | 2 (Macedon, Rome) | 2 (Macedon, Sparta) | **4** (Vikings, Persia, Macedon, Sparta) |

Sparta's wins by opponent (of 24 each; Macedon, Persia, Athens, India, Qin, Rome, Vikings): with the hoplites 20, 9, 17,
8, 1, 21, 20; without 9, 3, 14, 4, 0, 13, 8. By field (plain / river / hills): 58.9 / 55.4 / 57.1% and 35.7 / 28.6 /
26.8. Same winner in 115 of the 168 battles; average length 4.8 and 4.6 minutes; none drawn or unfinished.

What it shows: as with Macedon (#98, #100, #102), Sparta's 4 v 4 armies come in steps of about 25-45 points of win rate
(1-2-1-1-1-0 30%, 1-2-1-1-1-1 57%, 1-2-2-1-1-0 or 1-3-1-1-1-0 74-75%), and each step moves Macedon, the Vikings and
Persia by several points through their 24 battles against Sparta. The hoplite Macedon set (#102) stays the nearest:
two out, Sparta 0.1 over the line. The larger unit cap for eight armies (owner, #15) remains the other way: with more
units each step is a smaller share of the army.

Checked (game file unchanged, `08e9a5d`): CRLF 5,873 of 5,873 lines; `node tests/build-check.mjs` passed; `node
tests/unit-build.mjs` 53/53; `npm run test:unit` 65/65; `node tests/t1.mjs 1.1` all passed (22 s); `npm run
test:relay-unit` 121/121. Scenarios not run (no game change).

## 4 v 4: Macedon with allied hoplites for the second phalanx, tried, not kept (issue 24), 15 Dec 2026, branch issue-24-4v4-macedon-hoplites on 61510af

The step after "4 v 4: one unit more from the budget a pick leaves" below: a Macedon pick between its two 4 v 4 steps,
**1-1-1-0-1-1-1** (allied hoplites, 75 points, in the second phalanx's place: phalanx, hypaspists, allied hoplites,
Thessalians, archers, javelins; 475 points) as `PRESET_N[8]` macedon with `NK[8]` macedon 1.00 (budget 476). **Not kept:
Macedon fell from 63.7% to 36.3% and Sparta rose to 57.1%, so two nations are still outside 43-57%, as on `main`. The game
file is unchanged.** Linux cloud session, 2 worker threads on a machine shared with another builder.

**What it fields** (no battles: `buildArmies` + `defaultSpec`, the edited copy against `main`): in every 4 v 4
same-nation pairing (both ends, three fields) Macedon fields exactly 1-1-1-0-1-1-1 (budget 476, cap 7 or 8) where `main`
fields 2-1-0-0-1-1-1 (500); the 126 pairings without Macedon are identical. 4,000 seeded lineups (team, Friends vs
computer and all against all of 2 to 8 armies, random nations, levels, handicaps and extras, seed 2424): every team and
Friends vs computer lineup of 2 to 6 armies (1,905) and every all against all lineup of 2 to 8 (1,324, of which 360 of
seven or eight) identical; of team and Friends vs computer of seven or eight armies, 511 of 771 differ (those with a
Macedonian army), as meant. So 2 v 2, 3 v 3 and all against all could not change.

**Screening** (`make.mjs rr --size 4 --rounds 2 --vs macedon --force 'macedon=1-1-1-0-1-1-1' --seed 2460`, 28 battles,
the other seven nations with `main`): Macedon 35.7% (20.7-54.2); plain / river / hills 22 / 30 / 56%. Below the 40-60
asked for, but screenings of 28 have misread by 10-25 points here, and only Macedon's battles change, so the round-robin
was cheap and was run.

**Round-robin, the seeds of #95** (`make.mjs rr --size 4 --rounds 6`, seeds 2441 and 2442, 672 battles, 168 a nation).
Only Macedon's 168 battles were played, with `main` and with the edited copy (`run.mjs --game`); `main` on them gave
Macedon exactly #95's 107 wins. 24 of the 504 battles without Macedon (every 21st) played with both files gave
byte-identical lines. The table is `main`'s 672-battle table with Macedon's battles replaced:

| Nation | `main` (#95) | **Macedon 1-1-1-0-1-1-1** (95% range) |
|---|---|---|
| Macedon | 63.7% | **36.3** (29.4-43.8) |
| Sparta | 50.0 | **57.1** (49.6-64.4; 96 of 168, just over the line) |
| Vikings | 54.2 | 56.5 (49.0-63.8) |
| Persia | 53.6 | 56.5 (49.0-63.8) |
| India | 48.2 | 51.2 (43.7-58.6) |
| Qin | 45.8 | 50.0 (42.5-57.5) |
| Rome | 41.1 | 48.2 (40.8-55.7) |
| Athens | 43.5 | 44.0 (36.8-51.6) |
| Outside 43-57 | 2 (Macedon, Rome) | **2** (Macedon, Sparta) |

Macedon's wins by opponent (of 24 each; Persia, Athens, India, Qin, Sparta, Rome, Vikings): `main` 11, 17, 11, 20, 16,
15, 17; the hoplite army 6, 16, 6, 13, 4, 3, 13. By field (plain / river / hills): `main` 69.6 / 55.4 / 66.1%, the hoplite
army 37.5 / 30.4 / 41.1. Same winner in 108 of the 168 battles. Average length 4.8 minutes with `main`, 4.5 with the
hoplite army; none drawn or unfinished.

What it shows: the hoplites (a reserve unit, which waits) are worth far less than the second phalanx and less than a
60-point missile unit: Macedon 16.7% with nothing in that place (#98), 36.3% with allied hoplites, 63.7% with the
phalanx (`main`), 82.7% with an archer or javelin (#100). The hoplite army is the closest to even of these, and lifts Rome
into the band (41.1 to 48.2, mostly from beating Macedon 21 of 24 against 9), but Sparta's 20 wins against Macedon (8 on
`main`) put it 0.1 over 57. By the rule asked for (fewer than two nations out) it is not kept; it is a candidate for a
later set with a Spartan step down.

For the next agent: with this Macedon pick, Sparta (57.1%) is the only other nation out; screen a Spartan step down
against a set that includes it, confirmed on these seeds (only Macedon's and Sparta's battles change). The larger unit
cap for eight armies (owner, #15) is the other way.

Checked (game file unchanged, `61510af`): CRLF 5,872 of 5,872 lines; `node tests/build-check.mjs` passed; `node
tests/unit-build.mjs` 53/53; `npm run test:unit` 65/65; `node tests/t1.mjs 1.1` all passed (24 s); `npm run
test:relay-unit` 121/121. Scenarios not run (no game change).

## 4 v 4: one unit more from the budget a pick leaves, tried, not kept (issue 24), 15 Dec 2026, branch issue-24-4v4-leftover on 1c97065

The step after "4 v 4: `NK[8]` steps that keep the picks" below: let `presetFor` spend the budget left after scaling the
pick on **one unit more, the cheapest kind that still fits the budget and the unit cap**, only for armies with `nb === 8`
that are not all against all (`!side.nf`), so that an `NK[8]` step can field an army between the pick's steps. **Not kept:
both forms tried made Macedon far stronger, not weaker (82.7%), and left three nations outside 43-57% against two on
`main`. The game file is unchanged.** Linux cloud session, 2 worker threads per run on a machine shared with another
builder.

**What the rule fields** (no battles: `buildArmies` + `defaultSpec` for every 4 v 4 same-nation pairing):

- At the game's own `NK[8]` values it changes **no** 4 v 4 same-nation army: the budget left after each pick is below that
  nation's cheapest unit (Athens 12 left, India 11, Macedon 0, Persia 0, Qin 21, Rome 39 against the velites' 45, Sparta
  17, Vikings 4).
- Macedon at `NK[8]` 1.00 (budget 476): `main`'s 2-1-0-0-1-1-1 (500) does not fit, the pick scales to 1-1-0-0-1-1-1 (400)
  and the rule buys one 60-point unit: an archer when a tie goes to the first kind in roster order (**A**,
  1-1-0-0-1-2-1, 460), a javelin when it goes to the last (**J**, 1-1-0-0-1-1-2, 460). Below a budget of 460 nothing more
  fits, so 1-1-0-0-1-1-1 stays (16.7% in the step below).
- Rome: its cheapest unit is the velites, so the rule fields exactly the 3-0-1-3-1 of `NK[8]` 0.975 (73.2%, measured in
  the step below); no Roman army lies between. Rome was not run again.
- Lineups (4,000 seeded, `buildArmies` + `defaultSpec`, every kind; Classic by `defaultSpec('mac'|'per')` with random
  handicaps): with the rule alone, every lineup of 2 v 2, 3 v 3, five or six armies, uneven teams below seven armies, all
  against all of 3 to 8 and Classic (1,036) is identical to `main`; of the team battles and Friends vs computer of seven
  or eight armies, 70 of 532 differ (mixed nations, handicaps and the computer's `bud` leave room for a unit). With J
  plus Macedon 1.00, 363 of those 532 differ, every other lineup identical.

**Round-robin, the seeds of #95** (`make.mjs rr --size 4 --rounds 6`, seeds 2441 and 2442, 672 battles, 168 a nation).
Only Macedon's army changes, so only Macedon's 168 battles were played, with `main` and with each copy (`--game`); `main`
on them gave Macedon exactly #95's 107 wins. Each table is `main`'s 672-battle table with those battles replaced:

| Nation | `main` (#95) | **A**: archer, Macedon 1.00 (95% range) | **J**: javelin, Macedon 1.00 (95% range) |
|---|---|---|---|
| Macedon | 63.7% | **82.7** (76.3-87.7) | **82.7** (76.3-87.7) |
| Vikings | 54.2 | 53.6 | 53.6 |
| Sparta | 50.0 | 47.6 | 48.2 |
| Persia | 53.6 | 45.8 | 45.8 |
| Qin | 45.8 | 45.2 | 45.8 |
| India | 48.2 | 44.6 | **41.7** |
| Athens | 43.5 | **42.9** | 44.0 |
| Rome | 41.1 | **37.5** | **38.1** |
| Outside 43-57 | 2 | **3** | **3** |

Macedon's wins by opponent (of 24 each; Persia, Athens, India, Qin, Sparta, Rome, Vikings): `main` 11, 17, 11, 20, 16,
15, 17; A 24, 18, 17, 21, 20, 21, 18; J 24, 16, 22, 20, 19, 20, 18. By field (plain / river / hills): `main` 70 / 55 / 66%,
A 95 / 59 / 95, J 100 / 52 / 96. Average length 4.8 minutes with `main`, 3.5 (A) and 3.7 (J). None drawn or unfinished.

What it shows: in 4 v 4 Macedon's second phalanx (100 points) is worth less than a 60-point archer or javelin. Without it
and with nothing in its place Macedon won 16.7%; with a missile unit in its place, 82.7%. So a cheaper army is the
stronger one, and lowering Macedon's budget cannot bring it to 50% with this pick.

For the next agent: screen Macedon picks between 1-1-0-0-1-1-1 (16.7%) and these (82.7%), for example the allied
hoplites in the second phalanx's place (1-1-1-0-1-1-1, 475; a reserve unit waits, so it may be worth less than a missile
unit), set as `PRESET_N[8]` with a budget that fields it; Rome still has no army between its steps. The larger unit cap
for eight armies (owner, #15) is the other way.

Checked (game file unchanged, `1c97065`): CRLF 5,871 of 5,871 lines; `node tests/build-check.mjs` passed; `node
tests/unit-build.mjs` 53/53; `npm run test:unit` 65/65; `node tests/t1.mjs 1.1` all passed (25 s); `npm run
test:relay-unit` 121/121. With A's copy, `tests/unit-game.mjs` failed only the check that every 4 v 4 army is its
`PRESET_N[8]` pick (Macedon then fields two archers), as expected.

## 4 v 4: `NK[8]` steps that keep the picks, tried, not kept (issue 24), 15 Dec 2026, branch issue-24-4v4-nkmac on e21f0ae

The step after "4 v 4: Macedon down and Rome up" below: instead of swapping units in a pick, move only `NK[8]` (the
budget) for Macedon and Rome and keep the `PRESET_N[8]` picks of #95. **Not kept: no `NK[8]` value fields an army between
the steps already measured, and the one-step changes left three or four nations outside 43-57%, against two on `main`.
The game file is unchanged.** Linux cloud session, 2 worker threads on a machine shared with another builder.

**Which armies `NK[8]` can field** (no battles: `buildArmies` + `defaultSpec` for every 4 v 4 same-nation pairing, both
ends, `NK[8]` from 0.80 to 1.30 in steps of 0.005). `presetFor` rounds the pick down and then only adds units up to the
pick's own counts, so a budget between two steps leaves points unspent rather than buying a smaller unit:

| Nation (`main`) | `NK[8]` | Budget | Army fielded (roster order) |
|---|---|---|---|
| Macedon (1.05, 2-1-0-0-1-1-1) | 0.885-1.045 | 421-497 | 1-1-0-0-1-1-1 (400: a phalanx less) |
| Macedon | 1.05-1.175 | 500-559 | 2-1-0-0-1-1-1 (500, `main`) |
| Macedon | 1.18 | 562 | 2-1-0-0-1-2-1 (560: a second archer) |
| Rome (0.96, 3-0-1-2-1) | 0.895-0.97 | 502-544 | 3-0-1-2-1 (500, `main`) |
| Rome | 0.975-1.03 | 547-578 | 3-0-1-3-1 (545: one velites more) against Athens, India, Sparta and the Vikings (Rome's cap 8 there); 3-0-1-2-1 against Macedon, Persia and Qin (cap 7) |
| Rome | 1.035 | 581 | 4-0-1-2-1 (580) against the four above (cap 8) |

So Macedon has no army between 2-1-0-0-1-1-1 and 1-1-0-0-1-1-1, and Rome none between 3-0-1-2-1 and 3-0-1-3-1. Changing
one nation's `NK[8]` does not change any other nation's army (checked for every pairing at 1.04 and 0.975).

**Screening** (`make.mjs rr --size 4 --rounds 2 --vs N --nk ... --seed 2460`, 28 battles, the other seven with `main`):
Macedon `NK[8]` 1.04 (1-1-0-0-1-1-1) 14.3% (5.7-31.5); Rome 0.975 60.7% (42.4-76.4; only 16 of the 28 battles have the
new army).

**Round-robin, the seeds of #95** (`make.mjs rr --size 4 --rounds 6`, seeds 2441 and 2442, 672 battles, 168 a nation).
A change to one nation's `NK[8]` only changes battles in which that nation's army changes, so only those were played,
with the edited copy (`--game`) and with `main`: Macedon's 168 battles for Macedon 1.04, and Rome's 96 against Athens,
India, Sparta and the Vikings for Rome 0.975. `main` on Macedon's 168 battles gave Macedon exactly #95's 107 wins (63.7%),
and 24 Macedon-Rome battles played with the Rome 0.975 copy were identical line for line to `main`'s, as expected. Each
set's table is `main`'s 672-battle table with those battles replaced:

| Nation | `main` (#95) | **M**: Macedon 1.04 (95% range) | **H**: Rome 0.975 (95% range) | **M + H** (95% range) |
|---|---|---|---|---|
| Macedon | 63.7% | **16.7** (11.8-23.0) | **63.7** (56.2-70.6) | **16.7** (11.8-23.0) |
| Vikings | 54.2 | **63.7** (56.2-70.6) | 47.0 (39.6-54.6) | 56.5 (49.0-63.8) |
| Persia | 53.6 | 56.0 (48.4-63.2) | 53.6 (46.0-60.9) | 56.0 (48.4-63.2) |
| Sparta | 50.0 | **59.5** (52.0-66.7) | **37.5** (30.5-45.0) | 47.0 (39.6-54.6) |
| India | 48.2 | 53.6 (46.0-60.9) | 44.6 (37.3-52.2) | 50.0 (42.5-57.5) |
| Qin | 45.8 | 53.6 (46.0-60.9) | 45.8 (38.5-53.4) | 53.6 (46.0-60.9) |
| Athens | 43.5 | 47.0 (39.6-54.6) | **34.5** (27.8-42.0) | **38.1** (31.1-45.6) |
| Rome | 41.1 | 50.0 (42.5-57.5) | **73.2** (66.1-79.3) | **82.1** (75.7-87.2) |
| Outside 43-57 | 2 | **3** | **4** | **3** |

In the changed battles alone: Macedon 1-1-0-0-1-1-1 won 28 of 168 (16.7%; 23 / 16 / 11% on plain, river, hills) where
2-1-0-0-1-1-1 won 107; it beat no Roman or Spartan team and one Viking team in 24. Rome 3-0-1-3-1 won 85 of 96 (88.5%)
where 3-0-1-2-1 won 31 (32.3%): Sparta went from 21 of 24 to none, Athens 16 to 1, the Vikings 21 to 9, India 7 to 1.
One velites (45 points, the cheapest unit in the game) is worth more than 50 points of win rate for Rome against these
four, so even the smallest step overshoots. Average length 4.0 minutes with the changed army against 4.8-4.9 with
`main`'s; none drawn or unfinished.

For the next agent: at 4 v 4 neither nation has an army between its steps through `NK[8]`, and both one-step changes
overshoot by far more than the gap they close. What is left is the larger unit cap for eight armies (owner, #15), or a
change to `presetFor` itself (spending a budget's remainder on a cheaper unit outside the pick), which would reach every
team battle and Friends vs computer of three or more armies and need the 2 v 2 and 3 v 3 values measured again.

Checked (game file unchanged, `e21f0ae`): CRLF 5,865 of 5,865 lines; `node tests/build-check.mjs` passed; `node
tests/unit-build.mjs` 53/53; `npm run test:unit` 65/65; `node tests/t1.mjs 1.1` identical (23 s); `npm run
test:relay-unit` 121/121. With the Rome 0.975 copy, 4,000 seeded lineups (`buildArmies` + `defaultSpec`, team, Friends
vs computer and all against all of 2 to 8 armies): every lineup but team and Friends vs computer of seven or eight armies
identical to `main` (3,184; all against all of seven or eight reads its own `NKF[8]`), 509 of those 816 differ, as
meant; so 2 v 2, 3 v 3 and all against all could not change.

## 4 v 4: Macedon down and Rome up, tried, not kept (issue 24), 15 Dec 2026, branch issue-24-4v4-macrome on ca8c95f

The step after "4 v 4: Macedon and Athens swaps, set kept" below: with that set (E, now `PRESET_N[8]` on `main`) as the
opponents, Macedon one step down, Rome one step up, and Qin screened for the first time. **Not kept: both sets tried left
more nations outside 43-57% than `main`'s two (four and three), so the game file is unchanged.** Linux cloud session, 2
worker threads on a machine shared with another builder (about 0.35 battles a second).

Screening (one nation's four armies forced, the other seven nations with E, both ends, three fields,
`make.mjs rr --size 4 --rounds 2 --vs N --force ... --seed 2450`, 28 battles each, 95% range about +/-17):

| Nation (E's 672-battle run) | Swap (same budget unless noted) | Army | Won | plain / river / hills |
|---|---|---|---|---|
| Macedon (63.7%, 2-1-0-0-1-1-1) | a second archer for the javelins | 2-1-0-0-1-2-0 (500) | 67.9% | 78 / 50 / 78 |
| Macedon | a second javelin for the archers | 2-1-0-0-1-0-2 (500) | **42.9%** | 44 / 40 / 44 |
| Macedon | allied hoplites for the Thessalians | 2-1-1-0-0-1-1 (485) | 25.0% | 33 / 10 / 33 |
| Rome (41.1%, 3-0-1-2-1) | principes for the triarii | 3-1-0-2-1 (505) | 78.6% | 89 / 70 / 78 |
| Rome | a principes and a velites for a hastati and the equites | 2-1-1-3-0 (480) | **53.6%** | 44 / 60 / 56 |
| Rome | a fourth hastati for a velites (535) | 4-0-1-1-1 | 35.7% | 22 / 50 / 33 |
| Qin (45.8%, its game pick) | none: the pick as it plays | 2-2-1-1-1 (540) | 53.6% | 56 / 60 / 44 |

Qin plays near even against E, so it was left as it is. Rome 2-1-1-3-0 (480) cannot be put in `PRESET_N[8]` alone:
`presetFor` scales the pick up to Rome's 4 v 4 budget (539) and fields 2-1-1-4-0. With `NK[8]` rome 0.90 (budget 505,
below the 525 that would buy a fourth velites) it fields exactly 2-1-1-3-0; so the sets below carry that `NK[8]` value
too (only `NK[8]`/`PRESET_N[8]`; `NKF[8]` is its own frozen copy, so all against all is untouched). 4,000 seeded lineups
(`buildArmies` + `defaultSpec`) against `main` with set F: only team and Friends vs computer of seven or eight armies
differ (402), all 3,598 others identical; `test:unit` 66/66 with F (a new check pinning every nation's 4 v 4 army;
the old check that each `PRESET_N[8]` pick is fielded exactly failed with Rome's pick alone, which is how the scaling was
found). With F's two picks but not yet the `NK[8]` value: CRLF 5,865 of 5,865, `build-check` passed, `unit-build` 53/53,
`test:relay-unit` 121/121. T1.1 and the scenarios were not run, and the unit check was not kept, as nothing was kept.

Round-robins (`make.mjs rr --size 4 --rounds 6 --seed 2451`, 336 battles, 84 a nation; the same job list for both sets,
so the battles are paired; none drawn or unfinished; `--game` with a copy of the edited file):

- **F** = E with Macedon 2-1-0-0-1-0-2 and Rome 2-1-1-3-0 (`NK[8]` rome 0.90): average 4.6 minutes, south 50.9%.
- **G** = E with Rome 2-1-1-3-0 (`NK[8]` rome 0.90) only, Macedon as E: average 4.5 minutes, south 50.3%.

| Nation | E on `main` (#95, 672) | **F** (336, 95% range) | F by field: plain / river / hills | **G** (336, 95% range) | G by field |
|---|---|---|---|---|---|
| Macedon | 63.7% | **27.4** (19.0-37.7) | 21.4 / 42.9 / 17.9 | **67.9** (57.3-76.9) | 67.9 / 60.7 / 75.0 |
| Rome | 41.1 | **66.7** (56.1-75.8) | 71.4 / 57.1 / 71.4 | 57.1 (46.5-67.2) | 60.7 / 53.6 / 57.1 |
| Vikings | 54.2 | **59.5** (48.8-69.4) | 75.0 / 25.0 / 78.6 | 51.2 (40.7-61.6) | 60.7 / 28.6 / 64.3 |
| Athens | 43.5 | 56.0 (45.3-66.1) | 46.4 / 71.4 / 50.0 | 45.2 (35.0-55.9) | 32.1 / 64.3 / 39.3 |
| Sparta | 50.0 | 52.4 (41.8-62.7) | 46.4 / 53.6 / 57.1 | 45.2 (35.0-55.9) | 39.3 / 42.9 / 53.6 |
| Qin | 45.8 | 50.0 (39.5-60.5) | 39.3 / 71.4 / 39.3 | **42.9** (32.8-53.5) | 32.1 / 71.4 / 25.0 |
| India | 48.2 | 48.8 (38.4-59.3) | 67.9 / 17.9 / 60.7 | 50.0 (39.5-60.5) | 67.9 / 17.9 / 64.3 |
| Persia | 53.6 | **39.3** (29.5-50.0) | 32.1 / 60.7 / 25.0 | **40.5** (30.6-51.2) | 39.3 / 60.7 / 21.4 |
| Outside 43-57 | 2 | **4** | | **3** (Rome 57.1 on the line) | |

F was meant to run 672 battles (seeds 2451 and 2452); it was stopped after the first 336 (and 8 of the second) once four
nations were out, to try G in the time left. In F Macedon won 2 of 12 against Rome and against the Vikings, 1 of 12
against Athens and none against Sparta (but 10 of 12 against Persia); Rome beat Sparta 11 of 12 and Persia 10 of 12. Both swaps overshoot, as in every earlier step: the
screening's 42.9% and 53.6% became 27.4% and 66.7% in the round-robin, because each change also moves every other nation
(Persia falls 13-14 points in both sets). G shows Macedon's strength does not come from beating a weak Rome.

For the next agent: at 4 v 4 the unit steps are still too coarse for 43-57% everywhere: Macedon has no army between
2-1-0-0-1-1-1 (63.7-67.9%) and 2-1-0-0-1-0-2 (27.4%) at this budget, and Rome none between 3-0-1-2-1 (41.1%) and 2-1-1-3-0
(57.1-66.7%). What is left: an `NK[8]` step for Macedon with its E pick (e.g. a budget that drops the javelins, untried),
or the larger cap for eight armies (owner, #15). Screening at 28 battles misreads by 10-25 points here; 84 battles a
nation is the least that told the sets apart.

## 4 v 4: Macedon and Athens swaps, set kept (issue 24), 15 Dec 2026, branch issue-24-4v4-macath on b1bdb71

The step after "4 v 4 tuning through `PRESET_N[8]` swaps" below: with that section's set D (Rome 3-0-1-2-1, India
1-2-2-0-2, Sparta 1-2-1-1-1-1) as the opponents, same-budget swaps for Macedon and Athens, then the whole set confirmed
over 672 battles. **Kept: two nations fall outside 43-57% (Macedon high, Rome low), against four with the game's values,
so the set is now `PRESET_N[8]` in the game file.** Team battles and Friends vs computer of seven or eight armies only;
all against all of seven or eight skips `PRESET_N[8]` (`presetFor`: `side.nf === 8`), so it plays as before. Linux cloud
session, 2 worker threads on a machine shared with another run (0.25-0.33 battles a second). Qin (60.7% in D's run) was
not screened: no time.

At 4 v 4 Macedon fielded 2-0-1-0-1-1-1 (485 of 500, cap 7) and Athens 3-1-1-1-0 (455 of 497, cap 6).

Screening (one nation's four armies forced, the other seven nations with D, both ends, three fields,
`make.mjs rr --size 4 --rounds 2 --vs N --force ... --preset-n D --seed 2440`, 28 battles each, 95% range about +/-17):

| Nation (in D's run) | Swap | Army | Won | plain / river / hills |
|---|---|---|---|---|
| Macedon (36.9%) | hypaspists for the allied hoplites | 2-1-0-0-1-1-1 (500) | **53.6%** | 44 / 50 / 67 |
| Macedon | a third phalanx for the Thessalians | 3-0-1-0-0-1-1 (495) | 25.0% | 22 / 10 / 44 |
| Macedon | allied hoplites for the archers | 2-0-2-0-1-0-1 (500) | 7.1% | 0 / 20 / 0 |
| Macedon | Thessalians for the allied hoplites | 2-0-0-0-2-1-1 (500) | 64.3% | 44 / 80 / 67 |
| Athens (34.5%) | a hoplite for the archers | 4-1-0-1-0 (480) | 25.0% | 11 / 40 / 22 |
| Athens | a hoplite for the peltasts | 4-0-1-1-0 (485) | **50.0%** | 22 / 90 / 33 |
| Athens | allied hoplites for the peltasts | 3-0-1-1-1 (470) | 7.1% | 0 / 20 / 0 |
| Athens | hoplite for the peltasts, allied hoplites for the cavalry | 4-1-0-0-1 (465) | 3.6% | 11 / 0 / 0 |

Chosen and put in the game file as `PRESET_N[8]` (E = D plus): Macedon {phalanx 2, hypaspist 1, thessalian 1, archer 1,
javelin 1}, Athens {ath_hoplite 4, ath_archer 1, ath_cav 1}. Every 4 v 4 army in the run fielded exactly its pick (Persia
2-1-2-1-1, Qin 2-2-1-1-1 and the Vikings 1-4-0-1-1 as before).

Round-robin with E in the game file (`make.mjs rr --size 4 --rounds 6`, seeds 2441 and 2442, 672 battles, 168 a nation,
none drawn or unfinished, average 4.7 minutes, south 47.5%, north 52.5%):

| Nation | #86 (game's values) | D (#93, 336) | E seed 2441 | E seed 2442 | **E, both (95% range)** | E by field: plain / river / hills |
|---|---|---|---|---|---|---|
| Macedon | 47.6% | 36.9 | 69.0 | 58.3 | **63.7** (56.2-70.6) | 69.6 / 55.4 / 66.1 |
| Vikings | 41.7 | 48.8 | 54.8 | 53.6 | 54.2 (46.6-61.5) | 51.8 / 50.0 / 60.7 |
| Persia | 44.0 | 50.0 | 51.2 | 56.0 | 53.6 (46.0-60.9) | 55.4 / 57.1 / 48.2 |
| Sparta | 34.5 | 54.8 | 46.4 | 53.6 | 50.0 (42.5-57.5) | 50.0 / 46.4 / 53.6 |
| India | 64.3 | 58.3 | 47.6 | 48.8 | 48.2 (40.8-55.7) | 62.5 / 14.3 / 67.9 |
| Qin | 54.8 | 60.7 | 45.2 | 46.4 | 45.8 (38.5-53.4) | 44.6 / 58.9 / 33.9 |
| Athens | 46.4 | 34.5 | 45.2 | 41.7 | 43.5 (36.2-51.0) | 37.5 / 64.3 / 28.6 |
| Rome | 66.7 | 56.0 | 40.5 | 41.7 | **41.1** (33.9-48.6) | 28.6 / 53.6 / 41.1 |
| Outside 43-57 | 4 | 4 | 2 | 3 | **2** (Macedon, Rome) | |

Macedon's new army overshoots (the screening's 53.6% was against D's armies, one run of 28), Rome fell from 56.0 to 41.1
(Macedon's and Athens's stronger armies take wins from it; Rome loses most on the plain, 28.6%). Athens sits 0.5 above
the line.

Checked with E in the game file: CRLF 5,865 of 5,865 lines; `node tests/build-check.mjs` passed; `node tests/unit-build.mjs`
53/53; `npm run test:unit` 65/65 (new check: every `PRESET_N[8]` nation fields exactly its pick at 4 v 4, and all against
all of eight builds the same picks with `PRESET_N[8]` removed); `node tests/t1.mjs 1.1` identical (26 s); `npm run
test:relay-unit` 121/121; `npm run test:scenarios` 40/40 unchanged (none has seven or eight armies in teams). Armies and
default specs of 6,000 seeded lineups against `main` (`buildArmies` + `defaultSpec`): team, Friends vs computer and all
against all of 2 to 6 armies and all against all of 7 or 8 identical (5,275 lineups); team and Friends vs computer of 7
or 8 armies all differ (725), as meant. 24 seeded battles (12 of `rr --size 2 --seed 2026`, 12 of `rr --size 3 --seed
2027`) byte-identical to `main` (`cmp`). `npm run coverage` not run (time).

For the next agent: Macedon 2-1-0-0-1-1-1 is a step too strong and Rome 3-0-1-2-1 a step too weak against E. Screen
Macedon swaps between its old and new army and Rome swaps (its 2-1-1-3-0 screened 57.1% against the game's values in
#93) with E as the opponents, then confirm over 672 battles again; Qin was not screened. The other way is
still the larger cap for eight armies (owner, #15).

## 4 v 4 tuning through `PRESET_N[8]` swaps tried, not kept (issue 24), 15 Dec 2026, branch issue-24-4v4-presets on e2c2c63

The next step after "4 v 4 tuning through `NK[8]`" below: `PRESET_N[8]` picks that change **which** units an army fields
at the same budget, not how many (team battles of seven or eight armies only; all against all of seven or eight would
have kept its frozen picks through a guard on `side.nf`, like `NKF[8]`). **Not kept: the confirming round-robin left four
nations outside 43-57%, the same number as the game's values, so the game file is unchanged.** Linux cloud session, 2
worker threads on a shared machine (0.31-0.5 battles a second).

The game's 4 v 4 armies (every opponent, worked out with `buildArmies`/`defaultSpec`): Rome 2-1-1-2-1 (cost 515 of
539, cap 7-8), India 1-2-2-1-1 (510 of 511), Sparta 2-2-0-1-1-0 (505 of 522), Vikings 1-4-0-1-1 (490 of 494).

Screening (one nation's four armies, forced, against the other seven at the game's values, both ends, three fields,
`make.mjs rr --size 4 --rounds 2 --vs N --force ... --seed 2430`, 28 battles each, 95% range about +/-17 points):

| Nation (game's value, #86) | Swap | Army | Won |
|---|---|---|---|
| Rome (66.7%) | a hastati for the principes | 3-0-1-2-1 | 46.4% |
| Rome | velites for the equites | 2-1-1-3-0 | 57.1% |
| India (64.3%) | archers for the chariot | 1-2-3-1-0 | 100.0% |
| India | archers for the cavalry | 1-2-3-0-1 | 75.0% |
| India | swordsmen for an archer, a chariot for the cavalry | 1-3-1-0-2 | 17.9% |
| India | a chariot for the cavalry | 1-2-2-0-2 | 42.9% (57.1% screened and 59.5% in round-robin B before) |
| Sparta (34.5%) | 1-3-1-1-1-0 (a seventh unit) | 1-3-1-1-1-0 | 75.0% |
| Sparta | 1-2-1-1-1-1 (a seventh unit, as `NK` 0.94 gives) | 1-2-1-1-1-1 | 60.7% (as before; 57.1 / 50.0 in round-robins B, C) |
| Vikings (41.7%) | bondi for the raiders | 1-5-0-1-0 | 42.9% |
| Vikings | archers for the raiders | 1-4-0-2-0 | 78.6% |
| Vikings | bondi for the huscarl and the raiders | 0-6-0-1-0 | 21.4% |
| Vikings | bondi for the huscarl, a berserker for the raiders | 0-5-1-1-0 | 25.0% |

The Vikings have no swap within their budget (494) between 43% and 79%, so they kept their army. Chosen and put in the
game file as `PRESET_N[8]` (D): Rome {hastati 3, triarii 1, velites 2, equites 1}, India {elephant 1, ind_inf 2,
ind_archer 2, ind_chariot 2}, Sparta {spartiate 1, perioikoi 2, helot 1, archer 1, sp_cav 1, hoplite 1}; `NK` unchanged.
Every opponent then gives exactly these armies (Rome 500, India 500, Sparta 505).

Round-robin with D (`make.mjs rr --size 4 --rounds 6 --seed 2431`, 336 battles, 84 a nation, none drawn or unfinished,
average 4.4 minutes, south 49.7%, north 50.3%), beside #86 (the game's values, seeds 249 + 250):

| Nation | #86 | D (95% range) | D by field: plain / river / hills |
|---|---|---|---|
| Qin | 54.8% | **60.7** (50.0-70.5) | 60.7 / 64.3 / 57.1 |
| India | 64.3 | **58.3** (47.7-68.3) | 78.6 / 25.0 / 71.4 |
| Rome | 66.7 | 56.0 (45.3-66.1) | 53.6 / 57.1 / 57.1 |
| Sparta | 34.5 | 54.8 (44.1-65.0) | 64.3 / 42.9 / 57.1 |
| Persia | 44.0 | 50.0 (39.5-60.5) | 53.6 / 60.7 / 35.7 |
| Vikings | 41.7 | 48.8 (38.4-59.3) | 35.7 / 46.4 / 64.3 |
| Macedon | 47.6 | **36.9** (27.4-47.6) | 25.0 / 39.3 / 46.4 |
| Athens | 46.4 | **34.5** (25.2-45.2) | 28.6 / 64.3 / 10.7 |
| Outside 43-57 | 4 (Rome, India, Sparta, Vikings) | 4 (Qin, India, Macedon, Athens) | |

D narrows the spread (34.5-60.7 against 34.5-66.7) and brings Rome, Sparta and the Vikings inside, India 1.3 points
out; but Macedon and Athens fall out (the wins Sparta and Rome's new armies take come mostly from them) and Qin rises.
By the rule of this issue (keep only if fewer nations are out on a round-robin of the same size) D is not kept. Seed
noise between two 336-battle runs is several points a nation (+/-10 at 95%), so 4 against 4 says nothing either way.

Checked with D in the game file (then reverted): CRLF 5,864 of 5,864 lines; `node tests/build-check.mjs` passed;
`node tests/unit-build.mjs` 53/53; `npm run test:unit` 65/65 (with a new check for the picks and that all against all
of eight never reads them; not committed with the values); `node tests/t1.mjs 1.1` identical (21 s); `npm run
test:relay-unit` 121/121; `npm run test:scenarios` 40/40 unchanged (no scenario has seven or eight armies in teams;
`ffa-7-crossroads-fog` unchanged through the guard). Armies and specs of 4,688 seeded lineups (team, Friends vs
computer and all against all of 2 to 8 armies, team battles of seven or eight left out) identical to the game's; 24
seeded battles (12 of `rr --size 2 --seed 2026`, 12 of `rr --size 3 --seed 2027`) byte-identical (`cmp`).

For the next agent: D is the best start found so far (three of the four old misses inside). What is left is Macedon
and Athens (both lose most on the plain and in the hills) and Qin a little high; at 4 v 4 Macedon fields 2-0-1-0-1-1-1
(485 of 500) and Athens 3-1-1-1-0 (455 of 497, cap 6-7). Try swaps for those two with D's armies as the opponents
(`--preset-n '{"8":{...}}'` in every job), then one round-robin of all together, better of 672 battles (two seeds) to
get past the seed noise.

## 4 v 4 tuning through `NK[8]` tried, not reached (issue 24), 15 Dec 2026, branch issue-24-nk8-tuning on 926f3ee

Goal: every nation 43-57% in the 4 v 4 same-nation round-robin (it read Rome 66.7%, India 64.3%, Sparta 34.5% in #86)
by `NK[8]`, and `PRESET_N` at eight armies where no `NK` step lands in range. **Not reached in the time; no value is
changed in the game file.** What was measured, so the next agent does not repeat it (Linux cloud session, 2 worker
threads, shared machine, about 0.44 battles a second):

**Every unit is a step of 30 to 70 points.** At 4 v 4 an army has 6 or 7 units, and `NK[8]` only moves whole units.
Compositions each `NK[8]` value gives (worked out with `buildArmies`/`defaultSpec` against every opponent, no battles):
Rome 2-1-1-2-1 at 0.92-1.00 (the game's 0.96), 2-1-1-1-1 at 0.84-0.91, 1-1-1-2-1 at 0.78-0.83; India 1-2-2-1-1 at
0.94-0.96 (the game's 0.94), 1-2-1-1-1 at 0.84-0.93, 1-2-2-1-0 only at 0.8275-0.835; Sparta 2-2-0-1-1-0 at 0.96-1.00
(the game's 0.96), 1-2-1-1-1-1 at 0.93-0.95, 1-2-2-1-1-0 at 0.88-0.92, 2-2-1-1-1-0 at 1.01-1.07; Qin 2-2-1-1-1 at
1.06-1.12 (the game's 1.10), 2-2-1-1-0 at 0.95-1.05; Athens 3-1-1-1-0 at 0.84-0.88 (the game's 0.86), 3-2-1-1-0 at
0.89-0.90. With a `PRESET_N[8]` pick of Rome without triarii (2-1-0-2-1 at 0.76-0.83, 2-1-0-3-1 at 0.88-0.89) and of
India without cavalry (1-2-2-0-2 at 0.92-1.01).

Screening (one nation's four armies against the other seven nations at the game's values, both ends, three fields,
2 rounds = 28 battles each, 95% range about +/-17 points; `make.mjs rr --size 4 --rounds 2 --vs N` with `--nk` or `--force`):

| Nation | Army (`NK[8]` or forced) | Won | |
|---|---|---|---|
| Rome | 2-1-1-1-1 (`NK` 0.88) | 14.3% | the game's 2-1-1-2-1: 66.7% in #86 |
| Rome | 1-1-1-2-1 (`NK` 0.80) | 14.3% | |
| Rome | 2-1-0-2-1 (forced) | 53.6% | in the round-robin B below: 36.9% |
| Rome | 2-0-1-2-1 (forced) | 14.3% | |
| Rome | 2-1-0-3-1 (`PRESET_N`, `NK` 0.885, against B's other values) | 89.3% | |
| India | 1-2-2-1-0 (`NK` 0.83) | 71.4% | the game's 1-2-2-1-1: 64.3% in #86 |
| India | 1-1-2-1-1 (forced) | 14.3% | |
| India | 1-2-2-0-1 (forced) | 35.7% | |
| India | 1-3-2-0-1 (forced) | 78.6% | |
| India | 1-2-2-0-2 (forced) | 57.1% | in round-robin B: 59.5% |
| Sparta | 1-2-2-1-1-0 (`NK` 0.90) | 82.1% | the game's 2-2-0-1-1-0: 34.5% in #86 |
| Sparta | 1-2-1-1-1-1 (`NK` 0.94) | 60.7% | in round-robins B and C: 57.1%, 50.0% |
| Qin | 2-2-1-1-0 (`NK` 1.05, against B's values) | 14.3% | the game's 2-2-1-1-1 |
| Athens | 3-2-1-1-0 (`NK` 0.895, against B's values) | 92.9% | the game's 3-1-1-1-0 |

A first try of the next `NK` step for all three (Rome 0.88, India 0.90, Sparta 1.04; seed 2424, stopped after 59
battles) read Sparta 92.9% (14 battles), India 0 of 15, Rome 21.4% (14 battles). These are very small samples (95% ranges
about +/-25 points); read them only as the direction of the step.

Round-robins (same-nation teams, every ordered pair, three fields; `make.mjs rr --size 4 --rounds 6`, 336 battles,
84 a nation, none drawn or unfinished):

| Nation | #86 (game's values, seeds 249+250) | B: Rome 2-1-0-2-1, India 1-2-2-0-2, Sparta 1-2-1-1-1-1 (seed 2425, first 336 of 672) | C: Sparta 1-2-1-1-1-1 only (seed 2426) |
|---|---|---|---|
| Rome | 66.7% | 36.9 (27.4-47.6) | 63.1 (52.4-72.6) |
| India | 64.3 | 59.5 (48.8-69.4) | 67.9 (57.3-76.9) |
| Qin | 54.8 | 67.9 (57.3-76.9) | 63.1 (52.4-72.6) |
| Macedon | 47.6 | 44.0 (33.9-54.7) | 32.1 (23.1-42.7) |
| Athens | 46.4 | 28.6 (20.0-39.0) | 33.3 (24.2-43.9) |
| Persia | 44.0 | 52.4 (41.8-62.7) | 51.2 (40.7-61.6) |
| Vikings | 41.7 | 53.6 (43.0-63.8) | 39.3 (29.5-50.0) |
| Sparta | 34.5 | 57.1 (46.5-67.2) | 50.0 (39.5-60.5) |
| Outside 43-57 | 4 (Rome, India, Sparta, Vikings) | 4 (Qin, Rome, Athens, Sparta 57.1 = 48/84) | 6 (India, Qin, Rome, Athens, Macedon, Vikings) |

B was `NK[8]` India 0.96, Sparta 0.94, Rome 0.80 with `PRESET_N[8]` Rome {hastati 2, principes 1, velites 2,
equites 1} and India {elephant 1, ind_inf 2, ind_archer 2, ind_chariot 2}; C was `NK[8]` Sparta 0.94 alone. Neither is
better than the game's values (B moves the misses to other nations, C fixes Sparta and the wins it takes come from
Macedon, Athens and the Vikings, with a different seed), so neither was kept. Seed noise between two 336-battle runs is
several points a nation (#86's two halves differed by up to 17 points, Athens 38.1 and 54.8).

Checked along the way, with B's values in the game file (all passed except the expected scenario): CRLF 5,832 of
5,832 lines; `node tests/build-check.mjs`; `node tests/unit-build.mjs` 53/53; `npm run test:unit` 60/60; `node
tests/t1.mjs 1.1` identical (20 s); `npm run test:relay-unit` 121/121; `npm run test:scenarios` 39 of 40, the one
change `ffa-7-crossroads-fog` (seven armies, `NK[8]`: India's, Sparta's and Rome's armies changed, winner 0 -> 2, 535.6
-> 375.9 s), as expected for a change at seven or eight armies. **2 v 2 and 3 v 3 do not move:** 24 seeded battles (12
of `rr --size 2 --seed 2026`, 12 of `rr --size 3 --seed 2027`) played with the game file of 926f3ee and with B's gave
byte-identical result lines (`cmp`). What B would do in seven-army battles (compositions only): all against all of
seven and eight, the same armies as in 4 v 4; in 4 v 3 a three-army Roman team would drop from 3-2-1-2-1 to 3-1-0-3-1
and an Indian one from 2-3-1-1-1 to 1-3-3-0-3 (#87's question).

For the next agent: `NK[8]` alone cannot place eight nations within 43-57% while each army has 6-7 units; the steps
are too coarse (a velite more for Rome: 37% to 89%). Ways that might: `PRESET_N[8]` picks that swap a unit for a
cheaper or dearer one of the same role (as tried for Rome and India above), each confirmed against the others' final
armies, since moving one nation moves the rest; or a larger unit cap at eight armies (`MAX_UNITS`, the owner's call, it
changes how the game feels). Expect several hours of 2-thread runs.

## Uneven teams: a bonus for the smaller team (issue 87), 15 Dec 2026, branch issue-87-uneven-teams on 865d576

**Why the smaller team lost.** `buildArmies` gave a smaller team's armies `big / size` times the share, so both teams
had the same budget, and the unit cap was shared the same way (it does not bind in these battles: the armies' units
stay under it). The men and units fielded were about equal (for example 4 v 3 of the Macedonians: 1,936 men in 24 units
against 1,944 in 21). What the larger team still has more of costs nothing from the budget: a commander for every
army (one more lieutenant with his bodyguard, his aura and a separate computer plan) and one more line on the field.
At 4 v 3, where each army is smallest (six or seven units), that extra commander weighs most.

**The change** (`gaugamela-poc/index.html`, `buildArmies`): after the caps are shared out, each army of the smaller
team gets `unevenK(n, d)` = (1 + `UNEVEN[nb]`)^d more budget, d = the armies its team lacks, `UNEVEN` keyed like `NK`
(4 for three or four armies, 6 for five or six, 8 for seven or eight) = {4: 0.05, 6: 0.05, 8: 0.12}. The caps are
taken before the bonus, so the larger team's armies are exactly as before and the caps still add up to 72. Even teams
and all against all get 1 (no change at all).

**Screening** (`rr --size N --against M --rounds 1`, 56 battles, 1 worker each, seeds 8721 / 8732 / 8701): 2 v 1 at
0.05 46.4%; 3 v 2 at 0.05 46.4%; 4 v 3 at 0.05 39.3%, 0.08 39.3%, 0.12 50.0%, 0.15 84.3% (51 battles). One unit more
or less per army moves a nation by tens of points, so the rate climbs in steps.

**Confirmation with the final values** (fresh seeds, every ordered pair of nations, three fields, ends swapped every
other battle, computer on every side as `'peer'`, abilities on; 2 worker threads in all on a 4-core Linux session
shared with another run):

```sh
node tests/balance/make.mjs rr --size 2 --against 1 --rounds 3 --seed 87021 --out c21.jsonl    # 168
node tests/balance/make.mjs rr --size 2 --against 1 --rounds 3 --seed 87121 --out c21b.jsonl   # 168 more
node tests/balance/make.mjs rr --size 3 --against 2 --rounds 3 --seed 87032 --out c32.jsonl    # 168
node tests/balance/make.mjs rr --size 3 --against 2 --rounds 3 --seed 87132 --out c32b.jsonl   # 168 more
node tests/balance/make.mjs rr --size 4 --against 3 --rounds 3 --seed 87043 --out c43.jsonl    # 168
node tests/balance/make.mjs rr --size 4 --against 3 --rounds 3 --seed 87143 --out c43b.jsonl   # 168 more
node tests/balance/run.mjs <list> --out <results> --workers 1; node tests/balance/sum.mjs <results>
```

| Case | Battles | Smaller team before (#24) | Smaller team now (95% range) | By the smaller team's nation (21 battles each) |
|---|---|---|---|---|
| 2 v 1 | 168 | 36.3% | 49.4% (41.9-56.9) | Rome 81, Vikings 81, Persia 52, Sparta 52, Macedon 48, Athens 43, Qin 33, India 5 |
| 2 v 1, second seed | 168 | | 47.6% (40.2-55.1) | Vikings 86, Persia 62, Rome 57, Macedon 52, Athens 43, Qin 38, Sparta 33, India 10 |
| 2 v 1, both | 336 | | **48.5% (43.2-53.8)** | Vikings 83, Rome 69, Persia 57, Macedon 50, Athens 43, Sparta 43, Qin 36, India 7 (42 each) |
| 3 v 2 | 168 | 38.7% | 46.4% (39.1-54.0) | Athens 90, Rome 76, Vikings 62, Persia 57, Sparta 43, Macedon 24, Qin 14, India 5 |
| 3 v 2, second seed | 168 | | 48.2% (40.8-55.7) | Athens 86, Rome 81, Vikings 71, Persia 67, Qin 33, Sparta 24, Macedon 24, India 0 |
| 3 v 2, both | 336 | | **47.3% (42.0-52.7)** | Athens 88, Rome 79, Vikings 67, Persia 62, Sparta 33, Qin 24, Macedon 24, India 2 (42 each) |
| 4 v 3 | 168 | 15.5% | 51.8% (44.3-59.2) | Qin 100, Sparta 90, Persia 67, Rome 62, Athens 33, Vikings 24, India 19, Macedon 19 |
| 4 v 3, second seed | 168 | | 51.2% (43.7-58.6) | Sparta 86, Qin 81, Rome 67, Persia 62, Athens 38, Vikings 38, India 24, Macedon 14 |
| 4 v 3, both | 336 | | **51.5% (46.2-56.8)** | Qin 90, Sparta 88, Persia 64, Rome 64, Athens 36, Vikings 31, India 21, Macedon 17 (42 each) |

1,008 battles in all; no draws, none ran to the time limit; south and north 48-52% over each pair of runs. The target
(the smaller team 40-60%) is met at every size, and with 336 battles a size the whole 95% range lies inside it. By nation the spread stays wide, as it was before (#24: 0-86%); same-nation teams of uneven size are a different
army mix from the even battles `NK` was tuned on, and India's smaller teams lose nearly always: a per-nation matter for
`NK`/`PRESET_N`, outside this issue.

**Even teams unchanged.** 6,000 seeded random lineups (`buildArmies` and every army's `defaultSpec` compared as JSON,
old file against new): all 4,483 even ones (team 1 v 1 to 4 v 4, Friends vs computer 1 v 1 to 4 v 4 at every level,
all against all of 3 to 8) identical. 28 seeded battles (the first 10 of `rr --size 2 --seed 2026`, 10 of `rr --size 3
--seed 2027`, 8 of `rr --size 4 --seed 2028`) played with the game of 865d576 and the new one: byte-identical result
lines (`cmp`). Scenarios: all 40 unchanged (none is uneven).

Checks on this branch (in `site/`): CRLF 5,845 of 5,845 lines; `node tests/build-check.mjs` passed; `node
tests/unit-build.mjs` 53/53; `npm run test:unit` 63/63 (new: `unevenK` and `UNEVEN` exact, the larger team's share and
caps as before for every nation at 2 v 1, 3 v 1, 4 v 1, 3 v 2, 4 v 2 and 4 v 3, `checkArmies` with the bonus); `node
tests/t1.mjs 1.1` identical (20 s); `npm run test:relay-unit` 121/121; `npm run test:scenarios` 40/40 unchanged;
`PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs` in Chromium: 141 passed, the only failures Firefox and WebKit
not installed here and T6.3 battle speed 0.941 at 60 frames a second while two balance runs and another builder's
tests shared the 4 cores (passed in the coverage run: 1.003 / 1.002 / 1.001); `npm run coverage -- --quick` (with
`PERF_REPORT_ONLY=1`): every suite passed, game 90.1%, relay 100%, stand-in 100%, build 97.4%, overall 90.9%; floor
raised (game 89.6 to 90.1, overall 90.5 to 90.9).

## All against all: three and four armies tuned (issue 88, third step), 15 Dec 2026, branch issue-88-ffa-third on e2c2c63

After the second step (India's own pick) the other nations were still far from chance at three and four armies
(table in "India's own pick" above). This step changes only `NKF[3]` and `NKF[4]`, one unit at a time, chosen from the
compositions each value gives (worked out with `buildArmies`/`defaultSpec`, no battles; at three and four armies the
unit cap never binds, so a nation's army is the same against every opponent):

| Armies | Nation | `NKF` before | after | Army before | Army after (roster order) |
|---|---|---|---|---|---|
| 3 | Persia | 1.45 | **1.55** | 4-3-3-3-4 | 4-3-4-3-4 (one cavalry more) |
| 3 | Sparta | 0.84 | **0.76** | 3-3-2-1-1-0 | 2-3-2-1-1-1 (a Spartiate traded for a hoplite) |
| 3 | Rome | 1.01 | **1.09** | 3-3-2-3-2 | 4-3-2-3-2 (one hastati more) |
| 4 | Persia | 1.30 | **1.42** | 3-2-3-2-3 | 4-2-3-3-3 (a levy and a chariot more, the same archers) |
| 4 | Qin | 1.36 | **1.47** | 4-4-2-2-2 | 5-5-2-2-1 (a halberd and a swordsman more, a chariot less) |
| 4 | Macedon | 1.08 | **1.05** | 3-1-1-1-2-1-0 | 3-1-1-0-2-1-1 (Companions traded for javelins) |
| 4 | Sparta | 0.78 | **0.85** | 2-3-2-1-1-0 | 2-3-2-1-1-1 (one hoplite more) |
| 4 | Rome | 0.98 | **0.96** | 3-3-1-2-2 | 3-3-1-3-1 (equites traded for velites) |

Every other value, India's `PRESET_F`, five to eight armies, `NK`, `PRESET_N`, team battles and Classic unchanged.

**First candidate** (also Macedon 0.98 to 0.93 at three armies, which trades its Companions for javelins; four armies
without the Sparta and Rome changes; seeds 9903 / 9904, stopped early): three armies (120 battles, 45 a nation)
Macedon fell from 53.0% to **8.9%** (one unit, the Companions, worth about 40 points), the rest 22.2-42.2%; four armies
(105 battles, 52-53 a nation) 15.1-36.5% (Qin 23.1, from 7.5). Macedon at three armies was put back to 0.98.

**Confirmation** (the game file as committed, fresh seeds, 2 worker threads, machine shared with another builder):

```sh
node tests/balance/make.mjs ffamix --armies 3 --count 480 --seed 9913 --out k3.jsonl   # first 433 jobs played
node tests/balance/make.mjs ffamix --armies 4 --count 320 --seed 9914 --out k4.jsonl
node tests/balance/run.mjs <list> --out <results> --workers 2; node tests/balance/sum.mjs <results>
```

| Nation | 3 armies (433 battles, 162-163 each; chance 33.3) | before (second step, 540) | 4 armies (320 battles, 160 each; chance 25.0) | before (second step, 160) |
|---|---|---|---|---|
| Macedon | **42.3%** (35.0-50.0) | 53.0 | 21.3% (15.6-28.2) | 42.5 |
| Persia | 27.0 (20.8-34.3) | 18.2 | 18.1 (12.9-24.8) | 17.5 |
| Athens | 27.2 (20.9-34.5) | 25.2 | 32.5 (25.7-40.1) | 31.3 |
| India | **18.5** (13.3-25.2) | 27.1 | 28.1 (21.7-35.5) | 33.8 |
| Qin | 29.0 (22.6-36.4) | 28.1 | 25.6 (19.5-32.9) | 7.5 |
| Sparta | **43.8** (36.4-51.5) | 53.5 | 28.1 (21.7-35.5) | 20.0 |
| Rome | 41.1 (33.8-48.8) | 21.8 | 24.4 (18.4-31.6) | 25.0 |
| Vikings | 37.7 (30.6-45.3) | 39.9 | 21.9 (16.2-28.9) | 22.5 |
| Largest gap from chance | 14.8 | 20.2 | 7.5 | 17.5 |
| Average gap from chance | 7.9 | 11.6 | 3.7 | 8.1 |

Bold: more than 8 points from chance. **Four armies: every nation within chance +/- 8** (18.1-32.5% against 25, 160
battles a nation, ranges about +/- 7). **Three armies: closer, not yet within the target**: Sparta 43.8% and Macedon
42.3% still high (10.5 and 9.0 over), India 18.5% low (14.8 under; it read 27.1% with the same values in the second
step, so India's figure moves 9 points between seed sets of about 200 battles a nation, and India's pick is unchanged
here). The others 27.0-41.1%. Start places: three armies 28.4-37.9%, four 20.3-30.6%. Leader at half time wins 65.7%
(three) and 59.6% (four). Six armies unchanged (every army identical to before).

**Unchanged elsewhere.** 4,000 seeded random lineups (armies as faction, team, `bk`, cap, King, owner and the fielded
pick; `origin/main` against this branch): team 1,285 of 1,285 identical, Friends vs computer 1,361 of 1,361, all against
all of 5, 6, 7 and 8 armies 233, 221, 217 and 211 all identical; all against all of 3 and 4 armies 62 of 246 and 6 of
226 identical (the changed nations, and the caps, which share 72 by weight).

**Checks** (Linux cloud session, 4 shared cores): CRLF 5,855 of 5,855 lines; `build-check.mjs` passed;
`unit-build.mjs` 53 passed; `npm run test:unit` 64 passed (`NKF[3]` and `NKF[4]` now checked exactly; the want lines
at three armies Persia cap 32 4-3-4-3-4, at four Macedon 15 3-1-1-0-2-1-1, Persia 21 4-2-3-3-3, India 19; India's caps
24 and 19 in the mixed lineups); `t1.mjs 1.1` all passed (Classic identical); `test:relay-unit` 121 passed;
`test:scenarios` 40 of 40 after `--update`: eleven all-against-all battles of three or four armies rewritten on
purpose (winners changed: `ffa-4-crossroads` 1 to 0, `ffa-clock-02` 0 to 2, `-05` 1 to 2, `-06` 1 to 0, `-09` 2 to 0,
`-14` 0 to 2, `-18` 1 to 2; same winner, other length: `ffa-clock-01`, `-10`, `-13`, `-17`), every team, Classic and larger all-against-all battle unchanged;
`npm run coverage -- --quick` gate passed: overall 90.9%, game 90.1%, relay 100%, stand-in 100%, build 97.4% (every
suite passed except one e2e speed check, T6.3 camera speed 571 / 685 / 687 map units a second across frame rates,
not reported-only in the coverage run, while two balance runs and another builder's tests shared the 4 cores).

Next: three armies, Sparta and Macedon down and India up, confirmed with about 200 battles a nation (Macedon's next
step down loses the Companions and fell to 9% in the first candidate, so it may need a pick of its own in `PRESET_F`).

## All against all: fifth step, a Macedon pick between "with Companions" and "without" (issue 88), 15 Dec 2026, branch issue-88-ffa-fifth on ca8c95f: tried, not kept

Aim: at three armies of all against all, find a Macedon pick between its pick with the Companions (67.5% beside the
India and Sparta picks in the fourth step, branch `issue-88-ffa-fourth` and the issue #88 comment of 15 Dec 08:01 UTC;
`main` has no fourth-step section) and without them (21.4%), tested together with India's chariot-free pick
3-5-3-2-0 (`NKF[3]` 1.11) and Sparta's pick without its allied hoplites 2-3-2-1-1-0 (0.69) from the fourth step; keep the
values only if the largest gap from chance (33.3%) in the confirming run is below `main`'s 14.8. **Result: none of
the three confirming runs beat 14.8 (18.6, 19.9 and 22.2), so no value was changed; `main` is as it was.** Linux cloud session, 2 worker
threads, machine shared with another builder; `ffamix --armies 3` on Crossroads, each nation in 3 of 8 battles.

**Screening** (`ffamix --armies 3 --count 144 --seed 9511`, the same 144 battles for each Macedon pick, India and Sparta
forced to the picks above with the balance tools' `force`, 54 battles a nation, ranges about +/- 13):

| Nation | Macedon 3-1-1-1-1-1-0 (one Thessalian less) | **2-1-1-1-2-1-0 (one phalanx less)** | 3-1-1-0-3-1-0 (a Thessalian for the Companions) |
|---|---|---|---|
| Macedon | 55.6% | **42.6** | 59.3 |
| India | 33.3 | 37.0 | 25.9 |
| Rome | 38.9 | 37.0 | 38.9 |
| Vikings | 35.2 | 35.2 | 38.9 |
| Sparta | 18.5 | 31.5 | 20.4 |
| Persia | 33.3 | 29.6 | 31.5 |
| Athens | 27.8 | 27.8 | 27.8 |
| Qin | 24.1 | 25.9 | 24.1 |
| Largest gap | 22.3 | 9.3 | 26.0 |

**Confirming run 1** (the game file with `PRESET_F[3]` Macedon 2-1-1-1-2-1-0 and `NKF[3]` Macedon 0.84, India 3-5-3-2-0
and 1.11, Sparta 2-3-2-1-1-0 and 0.69; each fielded exactly as written, budgets 717 / 1,083 / 673 against costs 715 /
1,080 / 670; fresh seed 9631, 504 battles, 189 a nation, ranges about +/- 7):

| Nation | Run 1 (95% range) | Run 2 (95% range) | Run 3 (95% range) | `main` (third step, 433 battles) |
|---|---|---|---|---|
| Macedon | **51.9%** (44.8-58.9) | 35.7 (27.9-44.4) | 30.0 (23.8-37.1) | 42.3 |
| Vikings | 39.7 (33.0-46.8) | **53.2** (44.5-61.7) | 43.3 (36.3-50.6) | 37.7 |
| Rome | 39.2 (32.5-46.3) | 30.2 (22.8-38.7) | 36.7 (30.0-43.9) | 41.1 |
| India | 34.9 (28.5-42.0) | 41.3 (33.1-50.0) | 39.4 (32.6-46.7) | 18.5 |
| Athens | 29.1 (23.1-35.9) | 32.5 (25.0-41.1) | 34.4 (27.9-41.6) | 27.2 |
| Sparta | 28.6 (22.6-35.4) | 27.0 (20.0-35.3) | 28.9 (22.8-35.9) | 43.8 |
| Qin | 24.9 (19.2-31.5) | **16.7** (11.2-24.1) | **11.1** (7.3-16.5) | 29.0 |
| Persia | **18.5** (13.6-24.7) | 30.2 (22.8-38.7) | 42.8 (35.8-50.1) | 27.0 |
| Largest gap from chance | 18.6 | 19.9 | 22.2 | 14.8 |

Run 1: start places 30.4 / 32.7 / 36.9%, leader at half time wins 56.9%, battles 3.9 min on average, no draws. Macedon
still too strong with one phalanx less (screened 42.6% in 54 battles, 51.9% in 189), and Persia fell to 18.5%.

**Confirming run 2** (run 1's game with Macedon a further step down, 2-1-1-1-1-1-0 at `NKF[3]` 0.74, budget 632 against
cost 625, and Persia 1.65, which adds one levy: 5-3-4-3-4; fresh seed 9741, 336 battles, 126 a nation, ranges about
+/- 9): table above. Macedon on chance (35.7%) and Persia back to 30.2%, but the Vikings (53.2%, `NKF[3]` unchanged; 37.7
and 39.7 in the other runs) and Qin (16.7%) out. Start places 31.3-34.8%, leader at half time wins 51.2%, 4.0 min.

**What it shows.** India and Sparta sit inside 33.3 +/- 8 in every run with their fourth-step picks (India 34.9 and
41.3, Sparta 28.6 and 27.0), and Macedon's one-phalanx steps are about 15 points each (Companions kept: 3 phalanxes
55.6-67.5%, 2 phalanxes 2 Thessalians 51.9, 2 phalanxes 1 Thessalian 35.7). Nations move by 10-15
points between runs of 126-189 battles a nation (Vikings 39.7 to 53.2, Qin 24.9 to 16.7, Persia 18.5 to 30.2 with one
levy; in run 3 the Vikings a step down still 43.3, Qin a step up fell to 11.1), so a largest gap below 14.8 over eight nations needs either more battles per run than one sprint allows on 2
threads (about 0.6 battles a second) or a quieter measure. Next: keep Macedon 2-1-1-1-1-1-0 (0.74), India 3-5-3-2-0
(1.11) and Sparta 2-3-2-1-1-0 (0.69) as the base (each near chance in the runs where it played), and confirm over about
300 battles a nation (800 battles: some 25 minutes on 2 threads), pooling runs with the same values; Qin at three
armies needs a look of its own (16.7 and 11.1 beside these picks; its own pick, not only `NKF`).

**Unchanged elsewhere** (run 1's game against `origin/main`, own script: 4,000 seeded random lineups, armies compared as
`bk`, cap, `nb`, `nf` and `defaultSpec`): team 1,297 of 1,297 identical, Friends vs computer 1,297 of 1,297, all against
all of 4, 5, 6, 7 and 8 armies 216, 208, 253, 259 and 232 all identical; three armies 70 of 238 identical (lineups with
Macedon, India or Sparta, and the caps that share 72 by weight). With run 1's game `npm run test:unit` passed 65 checks
after pinning the new values (three armies: Macedon cap 18 2-1-1-1-2-1-0, Persia cap 34, India 3-5-3-2-0 cap 21 in the
mixed lineup and 23 alone, Macedon and Sparta 23 alone); CRLF 5,869 of 5,869 lines. Both the game change and those test
changes were reverted, as no value is kept, so the other suites were not run.

**Confirming run 3** (run 2's game with the Vikings a step down, `NKF[3]` 0.78, 2-5-1-1-1 in place of 2-5-1-2-1, and Qin a
step up, 1.3, 5-5-2-2-1 in place of 5-5-2-1-1; fresh seed 9851, 480 battles, 180 a nation, ranges about +/- 7): table
above (third column). Macedon 30.0% and Sparta 28.9% on chance again, India 39.4, but Qin fell to **11.1%** with a horse
archer more (largest gap 22.2) and Persia rose to 42.8. Start places 31.5-35.0%, leader at half time wins 55.9%, 4.0 min.
With run 3's game: CRLF 5,869 of 5,869 lines, `build-check.mjs` passed, `unit-build.mjs` 53 passed, `npm run test:unit`
65 passed (values pinned as in run 3: three armies Macedon cap 15 2-1-1-1-1-1-0, Persia cap 36 5-3-4-3-4),
`test:relay-unit` 121 passed, `t1.mjs 1.1` all passed (25 s; Classic identical). Reverted with the rest; scenarios not
run, as no value is kept.

Result files: every result line was checked against its own job list (seed, nations, start turn, forced picks): screening
432 of 432, run 3 480 of 480 (the shared scratch folder also held another builder's job lists, under other names; none
of its lines were in these results).

## All against all: sixth step, the three-army base confirmed on paired seeds (issue 88), 15 Dec 2026, branch issue-88-ffa-sixth on e21f0ae: kept

Aim: the fifth step's base for three armies of all against all (Macedon 2-1-1-1-1-1-0 at `NKF[3]` 0.74, India 3-5-3-2-0 at
1.11, Sparta 2-3-2-1-1-0 at 0.69, each as a `PRESET_F[3]` pick) against `main`'s values in one large run, **both games on
the same job list** (paired: the same seeds, nations and start turns, so the noise that moved nations 10-15 points between
the fifth step's runs falls on both alike). Keep the base only if its largest gap from chance (33.3%) is clearly below
`main`'s. Linux cloud session, 4 cores, the two games played side by side on 2 worker threads each (0.37-0.39 battles a
second each, 5.1-5.4 s of work a battle).

`node tests/balance/make.mjs ffamix --armies 3 --count 1200 --seed 9961`, the first 720 battles, each played with `main`'s
game file and with the candidate (`run.mjs --game`): 720 battles each, 270 a nation, ranges about +/- 6. Every result line
checked against its job (seed, nations, start turn): 720 of 720 for both; no draws, none unfinished, no errors. The
candidate fielded Macedon 2-1-1-1-1-1-0, India 3-5-3-2-0 and Sparta 2-3-2-1-1-0 in all 270 of their armies.

| Nation | `main` (95% range) | **Candidate, kept** (95% range) |
|---|---|---|
| Macedon | **50.0%** (44.1-55.9) | 36.3 (30.8-42.2) |
| Vikings | 42.2 (36.5-48.2) | **47.4** (41.5-53.4) |
| Rome | 40.4 (34.7-46.3) | 37.8 (32.2-43.7) |
| Sparta | 38.9 (33.3-44.8) | 28.9 (23.8-34.6) |
| Qin | 29.3 (24.2-34.9) | 27.0 (22.1-32.6) |
| Athens | **24.1** (19.4-29.5) | 30.0 (24.8-35.7) |
| Persia | **23.7** (19.0-29.1) | 25.9 (21.1-31.5) |
| India | **18.1** (14.0-23.2) | 33.3 (28.0-39.2) |
| Largest gap from chance | 16.7 | 14.1 |
| Nations outside 33.3 +/- 8 | 5 (Macedon, India, Persia, Athens, Vikings) | 1 (Vikings) |
| Root mean square gap | 10.4 | 6.6 |

Start places: `main` 32.6 / 32.2 / 35.1%, candidate 31.1 / 34.3 / 34.6%; battles 246 s and 240 s on average; the same
winner in 388 of the 720 pairs. The three nations whose values changed all moved onto chance (each range holds 33.3);
`main`'s figures here agree with its third-step run (Macedon 42.3, India 18.5, Sparta 43.8 in 433 battles) in direction.
**Kept**: the largest gap is lower (14.1 against 16.7) and only the Vikings, whose value did not change, stay outside
+/- 8 (they rose 5 points as Macedon fell); every other measure is far better. So the game file now has `NKF[3]` Macedon
0.74, India 1.11, Sparta 0.69 and `PRESET_F[3]` picks for all three (India's earlier 3-7-4-3-1 pick replaced).

**Unchanged elsewhere** (own script, 4,000 seeded random lineups, armies compared as `bk`, cap, `nb`, `nf`, nation, team
and `defaultSpec`, the new game against `main`): team battles 1,370 of 1,370 identical, Friends vs computer 1,264 of 1,264,
all against all of 4, 5, 6, 7 and 8 armies 219, 224, 234, 227 and 236 all identical; three armies 54 of 226 identical
(the lineups without Macedon, India or Sparta whose caps, shared by weight, did not move).

**Scenarios stored again on purpose** (`npm run test:scenarios -- --update`): five all-against-all battles of three armies
with one of these nations changed, `ffa-clock-01`, `-05`, `-09`, `-13`, `-17`; two winners changed (`ffa-clock-09` 0 to 2,
`ffa-clock-17` 0 to 2). Unit checks pinned to the new values (three armies: Macedon cap 16 2-1-1-1-1-1-0, Persia cap 35,
Athens cap 17; India 3-5-3-2-0, cap 22 in the mixed lineup and 23 alone; Macedon and Sparta alone field their picks).

Left: the Vikings at three armies (47.4%, `NKF[3]` 0.84; 39.7-53.2 in earlier runs), the next candidate for a step down,
judged on a paired run like this one; four armies Macedon and Persia (not screened this step for lack of time).

## All against all: seventh step, the Vikings at three armies and Macedon and Persia at four, on paired seeds (issue 88), 15 Dec 2026, branch issue-88-ffa-seventh on 1c97065: kept

Aim: the sixth step left only the Vikings outside 33.3 +/- 8 at three armies (47.4%, `NKF[3]` 0.84, 2-5-1-2-1). Try them
one unit down, and if time allows screen Macedon and Persia at four armies, every candidate **judged on paired seeds**: the
same `ffamix` battles played with `main`'s game file (1c97065) and with the candidate (`run.mjs --game`). A change to one
nation's value changes only the battles that nation is in (checked: 5 battles without the Vikings played with the first
candidate gave lines identical to `main`'s), so each candidate played only those battles and the rest were taken from
`main`'s run (paired merge by seed, nations and start turn). Rule: keep only if the largest gap from chance and the number
of nations outside +/- 8 both do not get worse and at least one improves. Linux cloud session, 4 cores shared with other
work, 1-3 worker threads per run.

Which values field which army (worked out with `buildArmies`/`defaultSpec` against every pair or triple of other nations,
no battles; the army was the same against every opponent at each value):

| Armies | Nation | Value | Army (roster order) |
|---|---|---|---|
| 3 | Vikings (huscarl, bondi, berserker, archer, raider) | 0.685-0.73 / 0.735-0.74 / 0.745-0.795 / **0.80-0.85** (`main` 0.84) | 2-4-1-1-1 / 2-4-1-2-1 / 2-5-1-1-1 / **2-5-1-2-1** |
| 4 | Persia (levy, immortal, cavalry, chariot, archer) | **1.42-1.47** (`main`) / 1.48-1.54 / 1.55 / 1.56-1.61 | **4-2-3-3-3** / 4-3-3-2-3 / 4-3-3-2-4 / 4-3-3-3-3 |
| 4 | Macedon (phalanx, hypaspist, hoplite, Companions, Thessalian, archer, javelin) | **1.02-1.07** (`main` 1.05) / 1.08-1.11 / 1.12-1.14 / 1.15-1.20 | **3-1-1-0-2-1-1** / 3-1-1-1-2-1-0 / 4-1-1-0-2-1-0 / 4-1-1-0-2-1-1 |

**Three armies**: `node tests/balance/make.mjs ffamix --armies 3 --count 1200 --seed 9961`, the first 720 battles (the
sixth step's list; `main`'s run reproduces the sixth step's kept table exactly), 270 a nation; each candidate played the
270 battles with the Vikings. No draws, none unfinished, no errors; each candidate fielded its army in all 270.

| Nation | `main` (Vikings 0.84, 2-5-1-2-1) | Vikings 0.77 (2-5-1-1-1, an archer less) | **Vikings 0.74 (2-4-1-2-1, a bondi less), kept** |
|---|---|---|---|
| Vikings | **47.4%** | **49.3** | 36.3 |
| Macedon | 36.3 | 33.0 | 40.4 |
| Rome | 37.8 | 32.2 | 37.8 |
| India | 33.3 | 31.1 | 34.1 |
| Athens | 30.0 | 35.9 | 31.9 |
| Persia | 25.9 | 31.9 | 30.7 |
| Sparta | 28.9 | 26.3 | 28.1 |
| Qin | 27.0 | 27.0 | 27.4 |
| Largest gap from 33.3 | 14.1 | 15.9 | **7.0** |
| Nations outside +/- 8 | 1 (Vikings) | 1 (Vikings) | **0** |
| Root mean square gap | 6.6 | 6.7 | **4.3** |

Ranges about +/- 6 at 270 a nation. The archer step did not help (the Vikings rose 1.9 points, inside the noise); the bondi
step took them 11.1 points down, and the same winner as `main` in 158 of the 270 changed battles. Start places 31.5 / 33.6 /
34.9% (`main` 33.9 / 32.1 / 34.0); battles 236 s on average (`main` 240). **Kept: `NKF[3]` vikings 0.74**, every nation now
within 33.3 +/- 8 on this run.

**Four armies**: `node tests/balance/make.mjs ffamix --armies 4 --count 480 --seed 9971`, the first 240 battles (all that
time allowed), 120 a nation, ranges about +/- 8: small, so read as a screening. Persia alone played its 120 battles,
Macedon alone its 120, both together the 177 with either.

| Nation | `main` | Persia 1.57 (4-3-3-3-3, an immortal more) | Macedon 1.16 (4-1-1-0-2-1-1, a phalanx more) | **Both, kept** |
|---|---|---|---|---|
| India | **35.8%** | **34.2** | 30.0 | 28.3 |
| Sparta | **33.3** | 30.8 | 30.0 | 29.2 |
| Athens | 30.8 | 30.8 | 31.7 | 30.8 |
| Qin | 27.5 | 24.2 | 30.0 | 30.0 |
| Rome | 24.2 | 25.0 | 21.7 | 22.5 |
| Vikings | 18.3 | **15.8** | 22.5 | 19.2 |
| Macedon | 18.3 | **14.2** | 21.7 | **16.7** |
| Persia | **11.7** | 25.0 | **12.5** | 23.3 |
| Largest gap from 25 | 13.3 | 10.8 | 12.5 | **8.3** |
| Nations outside +/- 8 | 3 | 3 | 1 | **1** (Macedon, 8.3 under) |
| Root mean square gap | 7.9 | 6.7 | 6.2 | **5.0** |

(Sparta 33.3 in `main` counts as 8.3 over.) Start places with both: 23.3 / 27.9 / 25.0 / 23.8% (`main` 24.6 / 28.7 / 23.8 /
22.9); battles 284 s against 274. Persia at 11.7% on `main` (the third step read 18.1% on other seeds) is the clearest
single figure; Macedon a phalanx more stayed low (16.7%, 18.3 before) while the others gave up the difference. **Kept:
`NKF[4]` persia 1.57, macedon 1.16**: largest gap 8.3 against 13.3, one nation outside against three. 120 battles a
nation cannot tell a few points apart: confirm on a larger paired four-army run.

**Unchanged elsewhere** (own script, 4,000 seeded random lineups, each army's faction, team, `bk`, cap, `nb`, `nf`, owner,
level, commander and `defaultSpec` compared between `main` and this branch): team battles 1,300 of 1,300 identical,
Friends vs computer 1,364 of 1,364, all against all of 5, 6, 7 and 8 armies 231, 237, 219 and 211 all identical; three
armies 163 of 247 and four armies 52 of 191 identical (the lineups with the changed nations, and the caps, which share 72
by weight).

**Scenarios stored again on purpose** (`npm run test:scenarios -- --update`): exactly the two four-army battles with
Macedon or Persia, `ffa-clock-06` and `ffa-clock-14` (both Vikings, Macedon, Persia, Athens); winners changed (`-06` 0 to
3, `-14` 2 to 0). No three-army scenario has the Vikings, so none changed; every other battle unchanged. Unit checks pinned
to the new values (`NKF[3]` and `NKF[4]` exactly; four armies Macedon cap 16 4-1-1-0-2-1-1, Persia cap 22 4-3-3-3-3, Athens
cap 10, India cap 18; India cap 18 in the mixed four-army lineup; a new exact check: the Vikings alone at three armies field
2-4-1-2-1).

**Checks** (Linux cloud session): CRLF 5,872 of 5,872 lines; `classic.html` unchanged; `build-check.mjs` passed;
`unit-build.mjs` 53 passed; `npm run test:unit` 65 passed; `t1.mjs 1.1` all passed (Classic identical); `test:relay-unit`
121 passed; `test:scenarios` 40 of 40 after `--update`.

Left: confirm four armies on a larger paired run (480 or more battles, 240 a nation; Macedon 16.7% the nearest to the
edge); three armies again on fresh paired seeds; five to eight armies have had no fresh runs.

## All against all: eighth step, four armies confirmed on a larger paired run, Sparta a step down (issue 88), 15 Dec 2026, branch issue-88-ffa-eighth on 61510af: kept

Aim: the seventh step judged four armies on only 120 battles a nation (Macedon 16.7%, 8.3 under). Confirm on a larger
**paired** run with fresh seeds: the same `ffamix` battles played with the game as it was before #101 (commit 1c97065,
`run.mjs --game`) and with `main` (61510af); then, for any nation still outside 25 +/- 8 on `main`, one `NKF[4]` step on the
same battles, kept only if the largest gap and the number of nations outside both do not get worse, one improves, and the
root mean square gap is no worse. As in the seventh step, a value change alters only the battles with that nation, so each
other game file played only those battles (before #101: the 365 with Macedon or Persia; the candidate: the 240 with Sparta)
and the rest were taken from `main`'s run (paired by seed and nations). Linux cloud session, 4 cores, 2 to 4 worker threads.

**Four armies**: `node tests/balance/make.mjs ffamix --armies 4 --count 960 --seed 9981`, the first 480 battles, **240 a
nation** (ranges about +/- 5.5). No draws, none unfinished, no errors. `main` played all 480 in 1,500 s on 2 workers.

| Nation | Before #101 (1c97065) | `main` (61510af) | **Sparta 0.84 (2-3-1-1-1-1, a helot less), kept** |
|---|---|---|---|
| Sparta | 31.7% | **33.3** | 30.0 |
| Athens | **33.3** | 24.6 | 28.3 |
| Macedon | 18.3 | 25.4 | 26.3 |
| Rome | 25.0 | 23.3 | 25.8 |
| Vikings | 25.8 | 22.9 | 24.6 |
| India | 29.6 | 28.3 | 24.2 |
| Persia | **15.4** | 22.1 | 20.8 |
| Qin | 20.8 | 20.0 | 20.0 |
| Largest gap from 25 | 9.6 | 8.3 | **5.0** |
| Nations outside +/- 8 | 2 (Persia, Athens) | 1 (Sparta, 8.3 over) | **0** |
| Root mean square gap | 6.0 | 3.9 | **3.2** |
| Start places 0 / 1 / 2 / 3 | 21.7 / 31.5 / 20.0 / 26.9 | 24.4 / 27.1 / 22.9 / 25.6 | 24.8 / 26.0 / 22.3 / 26.9 |
| Average length | 273 s | 279 s | 283 s |

Wins out of 240: before #101 Athens 80, Sparta 76, India 71, Vikings 62, Rome 60, Qin 50, Macedon 44, Persia 37; `main`
Sparta 80, India 68, Macedon 61, Athens 59, Rome 56, Vikings 55, Persia 53, Qin 48; candidate Sparta 72, Athens 68, Macedon 63,
Rome 62, Vikings 59, India 58, Persia 50, Qin 48. The seventh step's kept values are confirmed: Macedon 25.4% and Persia
22.1% on `main` against 18.3 and 15.4 before (Macedon's 16.7 in the seventh step was the small sample). Sparta's step:
`NKF[4]` 0.85 fields 2-3-2-1-1-1 and 0.84 fields 2-3-1-1-1-1 against every triple of other nations (0.80-0.84 the same;
0.79 2-3-1-2-1-0); the 240 changed battles kept the same winner in 103. Leader at half time won 57.7% on `main`.
**Kept: `NKF[4]` sparta 0.84**: every nation within 25 +/- 8 on 240 battles a nation (Persia and Qin the lowest, 20.8 and
20.0).

**Three armies, a fresh check of `main`** (no value changed at three armies): `ffamix --armies 3 --count 480 --seed 9991`,
480 battles, 180 a nation (ranges about +/- 7), 540 s on 3 workers, no draws or errors: India 38.9%, Vikings 37.8, Rome
36.1, Persia 35.0, Athens 34.4, Sparta 29.4, Macedon 28.9, Qin 26.1; largest gap from 33.3 **7.2** (Qin), **no nation
outside +/- 8**, RMS 4.3 (the seventh step's paired run: 7.0, none, 4.3); start places 34.4 / 32.1 / 33.5%; 237 s average.

**Unchanged elsewhere** (own script, 4,000 seeded random lineups, each army's faction, team, `bk`, cap, `nb`, `nf`, owner,
level, commander and `defaultSpec` compared between `main` and this branch): team battles 1,287 of 1,287 identical, Friends
vs computer 1,368 of 1,368, all against all of 3, 5, 6, 7 and 8 armies 227, 210, 256, 236 and 194 all identical; four
armies 130 of 222 identical (the lineups with Sparta, and the caps, which share 72 by weight).

**Scenarios stored again on purpose** (`npm run test:scenarios -- --update`): exactly the three four-army battles with
Sparta, `ffa-clock-02`, `-10` and `-18` (India, Qin, Sparta, Rome); winners changed (`-02` 2 to 3, `-10` 1 to 2, `-18` 2 to
0); every other battle unchanged. Unit checks: `NKF[4]` pinned to the new exact values, and a new exact check: Sparta alone
at four armies fields 2-3-1-1-1-1.

**Checks** (Linux cloud session): CRLF 5,873 of 5,873 lines; `classic.html` unchanged; `build-check.mjs` passed;
`unit-build.mjs` 53 passed; `npm run test:unit` 65 passed; `t1.mjs 1.1` all passed (Classic identical, 20 s);
`test:relay-unit` 121 passed; `test:scenarios` 40 of 40 after `--update`.

Left: three and four armies are now within target on runs of 180 and 240 battles a nation; five to eight armies have had
no fresh runs since the first step (`NKF[6]`, `NKF[8]`); a second fresh four-army run would show whether Sparta's step holds.

## All against all: ninth step, fresh runs at four, six and eight armies (issue 88), 15 Dec 2026, branch issue-88-ffa-nine on 08e9a5d: measured, no value changed

Aim: a second fresh-seed four-army run (does Sparta's step of #103 hold?) and the first fresh runs at five to eight armies
since the first step (`NKF[6]`, `NKF[8]`; `NKF[8]` is the frozen copy of `NK[8]`). A value would change only on a paired
run showing fewer nations out and a smaller largest gap; the runs took the session's time, so none was tried. Game file
of `main` (08e9a5d), Linux cloud session, 4 cores shared with another builder (load 8-12), 4 worker threads (2 for four
armies, 1 each for six and eight), each run stopped at 45 minutes and cut to a prefix in which every nation played
equally often. No draws, none unfinished, no errors.

```sh
node tests/balance/make.mjs ffamix --armies 4 --count 960 --seed 10041   # first 674 played: 337 a nation
node tests/balance/make.mjs ffamix --armies 6 --count 400 --seed 10061   # first 288 played: 216 a nation
node tests/balance/make.mjs ffamix --armies 8 --count 200 --seed 10081   # all 200: every nation in every battle
```

| Nation | 4 armies (chance 25.0) | 95% range | 6 armies (chance 16.7) | 95% range | 8 armies (chance 12.5) | 95% range |
|---|---|---|---|---|---|---|
| Macedon | 25.8% | 21.4-30.7 | 17.6% | 13.1-23.2 | 9.0% | 5.8-13.8 |
| Persia | 26.4 | 22.0-31.4 | 19.4 | 14.7-25.2 | 8.0 | 5.0-12.6 |
| Athens | 29.7 | 25.0-34.8 | 16.2 | 11.9-21.7 | 13.5 | 9.4-18.9 |
| India | 25.8 | 21.4-30.7 | 12.5 | 8.7-17.6 | **3.5** | 1.7-7.0 |
| Qin | 19.3 | 15.4-23.8 | 19.4 | 14.7-25.2 | **0.0** | 0.0-1.9 |
| Sparta | 31.5 | 26.7-36.6 | 12.0 | 8.3-17.1 | **26.0** | 20.4-32.5 |
| Rome | 19.3 | 15.4-23.8 | 24.1 | 18.9-30.2 | 13.0 | 9.0-18.4 |
| Vikings | 22.3 | 18.1-27.0 | 12.0 | 8.3-17.1 | **27.0** | 21.3-33.5 |
| Largest gap from chance | **6.5** (Sparta) | | **7.4** (Rome) | | 14.5 (Vikings) | |
| Nations outside +/- 8 | **0** | | **0** | | 4 | |
| Root mean square gap | 4.2 | | 4.1 | | 9.1 | |
| Start places | 23.0-27.4% | | 15.3-19.4% | | 6.0-17.5% | |
| Average length | 4.7 min | | 5.7 min | | 6.4 min | |
| Leader at half time won | 58.6% | | 59.4% | | 54.3% | |

- **Four armies: Sparta's step holds.** Every nation within 25 +/- 8 on 337 battles a nation (ranges about +/- 5); Sparta
  31.5% the highest (33.3 on `main` before #103, 30.0 after, on seed 9981), Qin and Rome 19.3 the lowest. Two runs now.
- **Six armies: within target** on 216 battles a nation, the first fresh run since the first step (the reviewer's seed
  4444, 60 a nation, had a largest gap of 15.0): Rome 24.1% the highest, India, Sparta and the Vikings 12.0-12.5 the
  lowest. Armies fielded (one each, every battle): Qin 4-3-2-1-1 (868 men), Persia 2-1-4-3-3 (810), India 2-4-3-2-1
  (746), Athens 4-2-1-1-1 or 4-1-1-1-1 (717), Rome 4-1-1-3-1 or 3-1-1-3-1 (711), Macedon 3-1-1-0-1-1-0 (696), Sparta
  2-2-1-1-1-1 (622), Vikings 2-2-1-1-1 (576).
- **Eight armies: far off.** Four nations outside 12.5 +/- 8: the Vikings 27.0% and Sparta 26.0% above, India 3.5% and
  Qin **0 of 200** below. `NKF[8]` (frozen from `NK[8]`, tuned for 4 v 4) was never tuned for all against all. At eight
  armies each nation fields one fixed army against every lineup (all eight nations in every battle): Vikings 1-4-0-1-1
  (624 men), Persia 2-1-2-1-1 (578), Qin 2-2-1-1-1 (536), Macedon 2-0-1-0-1-1-1 (532), Rome 2-1-1-2-1 (516), Athens
  3-1-1-1-0 (504), Sparta 2-2-0-1-1-0 (492), India 1-2-2-1-1 (410). Place 3 won 6.0% (12 of 200; others 10.5-17.5%),
  probably noise of 200 battles with eight places. Seven armies not run.

Left: eight (and seven) armies need their own `NKF[8]` (and, for India and Qin, perhaps a `PRESET_F[8]` pick), judged on
paired runs: about 200 battles of eight armies take 45 minutes on one thread; Qin and India up, Sparta and the Vikings
down. Three armies was checked fresh in #103 (seed 9991); four and six armies are within target on fresh runs.

## All against all: tenth step, seven and eight armies get `NKF[8]` values of their own, on paired seeds (issue 88), 15 Dec 2026, branch issue-88-ffa-eight on 81a599a: kept

Aim: the ninth step found eight armies far off (seed 10081, 200 battles: Qin 0 of 200, India 3.5%, Sparta 26.0, Vikings
27.0; chance 12.5, target +/- 8). `NKF[8]` was a frozen copy of `NK[8]` (tuned for 4 v 4) and is read only by all against
all of seven or eight armies (`nkfOf`). Give it values of its own: Qin and India up, Sparta and the Vikings down, judged on
**paired** runs (the same `ffamix` job lists played with `main`, 81a599a, and with each candidate through `run.mjs
--game`). At eight armies every nation is in every battle and fields one fixed army, so every battle changes with any
value. Kept only if the number of nations outside 12.5 +/- 8 and the largest gap both clearly fall. Linux cloud session,
4 cores, 4 worker threads in all (about 1 s of wall time per eight-army battle). No draws, none unfinished, no errors.

```sh
node tests/balance/make.mjs ffamix --armies 8 --count 200 --seed 10081   # the ninth step's list: all 200
node tests/balance/make.mjs ffamix --armies 8 --count 400 --seed 10101   # a fresh list: all 400
node tests/balance/run.mjs <list> --out <res> --workers 2-4 [--game <candidate copy>]
```

`main` on seed 10081 gave exactly the ninth step's figures again (same wins for every nation).

**The armies** (`NKF[8]`, the army each value fields at eight armies: roster order, cap, men; the caps share 72 by weight,
so a nation's cap moves when others' values move):

| Nation | `main` | Candidate A | **Candidate B (kept)** |
|---|---|---|---|
| India | 0.94: 1-2-2-1-1, cap 7, 404 men | 1.2: 1-3-2-2-1, cap 9, 564 | **1.2**: 1-3-2-2-1, cap 9, 564 |
| Qin | 1.10: 2-2-1-1-1, cap 9, 476 | 1.45: 3-3-1-1-1, cap 11, 656 | **1.35**: 3-2-1-1-2, cap 10, 584 |
| Sparta | 0.96: 2-2-0-1-1-0, cap 7, 432 | 0.92: 1-2-1-1-1-0, cap 6, 396 | **0.92**: 1-2-2-1-1-0, cap 7, 444 |
| Vikings | 0.88: 1-4-0-1-1, cap 7, 564 | 0.84: 1-3-0-1-1, cap 6, 468 | **0.84**: 1-3-0-1-1, cap 6, 468 |
| Others | Macedon 2-0-1-0-1-1-1 (cap 8), Persia 2-1-2-1-1 (cap 9), Athens 3-1-1-1-0 (6), Rome 2-1-1-2-1 (7) | same armies; Persia cap 8 | same armies; Persia cap 8 |

Sparta 0.92 cannot keep both Spartiate units (two cost 220 of a 500 budget with the rest of the pick), so it fields one
Spartiate less; with B's Qin its cap of 7 takes a second helot. The Vikings at 0.84 lose a bondi; 0.80 would drop them to
cap 5 and 1-2-0-1-1. India at 1.25-1.3 would field 2-3-1-1-1 (fewer men), 1.4 2-3-2-1-1, so 1.2 is the step that adds men.

**Win rates** (wins / battles; every nation plays every battle, so 200 or 400 a nation; 95% ranges about +/- 4.5 at 200 and
+/- 3.5 at 400):

| Nation | `main` 10081 | A 10081 | **B 10081** | `main` 10101 | A 10101 | **B 10101** | `main` both | A both | **B both** |
|---|---|---|---|---|---|---|---|---|---|
| Macedon | 9.0% | 12.0 | 15.5 | 11.3 | 12.8 | 14.0 | 10.5 | 12.5 | 14.5 |
| Persia | 8.0 | 8.5 | 4.0 | 8.0 | 5.8 | 5.5 | 8.0 | 6.7 | 5.0 |
| Athens | 13.5 | 19.0 | 17.0 | 13.5 | 12.5 | 19.0 | 13.5 | 14.7 | 18.3 |
| India | **3.5** | 12.0 | 10.5 | 5.3 | 7.5 | 13.0 | 4.7 | 9.0 | 12.2 |
| Qin | **0.0** | 16.0 | 12.0 | **2.3** | **26.5** | 10.8 | **1.5** | **23.0** | 11.2 |
| Sparta | **26.0** | 12.0 | 15.5 | **23.3** | 13.5 | 15.3 | **24.2** | 13.0 | 15.3 |
| Rome | 13.0 | 11.0 | 13.0 | 11.8 | 12.0 | 10.8 | 12.2 | 11.7 | 11.5 |
| Vikings | **27.0** | 9.5 | 12.5 | **24.8** | 9.5 | 11.8 | **25.5** | 9.5 | 12.0 |
| Largest gap from 12.5 | 14.5 | 6.5 | 8.5 (Persia) | 12.3 | 14.0 | 7.0 (Persia) | 13.0 | 10.5 | **7.5** (Persia) |
| Nations outside +/- 8 | 4 | 0 | 1 (Persia, 8.5) | 3 | 1 | **0** | 3 | 1 | **0** |
| Root mean square gap | 9.1 | 3.2 | 3.8 | 7.5 | 5.9 | 3.7 | 8.0 | 4.6 | **3.6** |
| Average length | 6.4 min | 6.0 | 6.0 | 6.3 | 6.0 | 6.1 | | | |

- **Candidate A** (India 1.2, Qin 1.45, Sparta 0.92, Vikings 0.84) was even on seed 10081 (no nation out, largest gap 6.5)
  but the fresh seed showed Qin's step too large: 26.5% (14.0 over), pooled 23.0%.
- **Candidate B** (A with Qin 1.35: 3-2-1-1-2 instead of 3-3-1-1-1, a chariot for a swordsman) on both lists: pooled over
  600 battles **no nation outside 12.5 +/- 8, largest gap 7.5 against 13.0 on `main`, RMS 3.6 against 8.0**. Persia is
  the lowest (5.0% pooled, 4.0 and 5.5 by list; just outside on seed 10081 at 4.0) and Athens the highest (18.3); Persia's
  value did not change (8.0% on `main`), so it is the next to look at.
- Start places with B, seed 10101: 10.3-14.8% (place 3 lowest, place 4 highest). Leader at half time won 57.3% (10081)
  and 55.9% (10101).

**Kept: `NKF[8]` india 1.2, qin 1.35, sparta 0.92, vikings 0.84** (Macedon, Persia, Athens and Rome unchanged).

**Seven armies, a fresh run with the kept values** (report only; the first seven-army run): `ffamix --armies 7 --count 240
--seed 10071`, 240 battles, 210 a nation, 325 s on 4 workers (5.9 min average length):

| Nation | Vikings | Athens | Macedon | Rome | Sparta | Qin | India | Persia |
|---|---|---|---|---|---|---|---|---|
| Win rate (chance 14.3) | **23.8%** | 19.0 | 16.7 | 16.7 | 13.3 | 9.5 | 8.6 | 6.7 |
| 95% range | 18.6-30.0 | 14.3-24.9 | 12.2-22.3 | 12.2-22.3 | 9.4-18.6 | 6.2-14.3 | 5.5-13.1 | 4.0-10.9 |

Largest gap 9.5 (Vikings), one nation outside 14.3 +/- 8 (the Vikings), RMS 5.5; Persia 7.6 under. Start places 9.2%
(place 4) to 18.3% (place 3). Leader at half time won 66.7%. Seven armies share `NKF[8]` with eight, so a value of its
own for seven would need a key of its own (`nkfOf`); not tried.

**Unchanged elsewhere** (own script, 4,000 seeded random lineups, each army's faction, team, `bk`, cap, `nb`, `nf`, owner,
level, commander and `defaultSpec` compared between `main` and this branch): team battles 1,373 of 1,373 identical,
Friends vs computer 1,312 of 1,312, all against all of 3, 4, 5 and 6 armies 227, 248, 225 and 212 all identical; seven
armies 0 of 203 and eight armies 1 of 200 identical (the one with none of India, Qin, Sparta and the Vikings).

**Scenarios stored again on purpose** (`npm run test:scenarios -- --update`): exactly `ffa-7-crossroads-fog` (the only
seven- or eight-army battle; winner 0 to 6, 535.6 s to 353.1 s, 53 to 58 units); every other battle unchanged. Unit
checks: `NKF[8]` pinned to the new values, the eight-army armies of the first eight nations and India's at eight armies.

**Checks** (Linux cloud session): CRLF 5,874 of 5,874 lines; `classic.html` unchanged; `build-check.mjs` passed;
`unit-build.mjs` 53 passed; `npm run test:unit` 65 passed; `t1.mjs 1.1` all passed (Classic identical, 14 s);
`test:relay-unit` 121 passed; `test:scenarios` 40 of 40 after `--update`; `online.mjs ffa7` all checks passed (2 timing
targets reported only: T4.2 and T4.3); `xvfb-run -a node tests/e2e.mjs` with `PERF_REPORT_ONLY=1`: 144 checks passed in Chromium; failed only Firefox and WebKit
(not installed here) and once the tablet group's "buttons: Halt stops the units, Charge orders a charge, the King's ability
is used" (a Classic solo battle, which never reads `NKF`): it fails now and then on `main` too (1 of 3 runs of `e2e.mjs
tablet --browsers=chromium` with `main`'s game file, 1 of 2 with this branch's); speed targets T3.2 and T3.3 missed,
reported only.
The session's Playwright wanted Chromium build 1255 and the machine has 1243, so the browser tests ran with
`PLAYWRIGHT_BROWSERS_PATH` pointing at a scratch folder of links to the installed builds (nothing installed).

Left: Persia at seven and eight armies (5-7%, the lowest; Athens and the Vikings the highest at seven), confirmed on a
larger run; seven armies a key of its own if it stays off; five armies not run on its own since the first step.

## All against all: eleventh step, seven armies get `NKF[7]` of their own, on paired seeds (issue 88), 15 Dec 2026, branch issue-88-ffa-seven on 8e76f19: kept

Aim: seven armies shared `NKF[8]` with eight, and the tenth step's first seven-army run (seed 10071, 240 battles, 210 a
nation) had the Vikings high (23.8%) and Persia low (6.7%) against chance 14.3 (target +/- 8). First `nkfOf` got a key of
its own for seven armies, `NKF[7]`, an exact copy of `NKF[8]` (nothing changes by itself); then candidates for `NKF[7]`
were judged on **paired** runs (the same `ffamix` job lists played with `main` plus the copy, and with each candidate,
through `run.mjs --game`). Linux cloud session, 4 cores shared with other sessions (load 13-22), 4 workers per run, two
runs at a time; 6 to 15 s of wall time per seven-army battle, so the fresh list was cut to its first 120 battles.
No draws, none unfinished, no errors.

```sh
node tests/balance/make.mjs ffamix --armies 7 --count 240 --seed 10071   # the tenth step's list: all 240
node tests/balance/make.mjs ffamix --armies 7 --count 240 --seed 10171   # a fresh list: its first 120 battles
node tests/balance/run.mjs <list> --out <res> --workers 4 --game <copy>
```

**The copy changes nothing**: own script, 4,000 seeded random lineups (team battles, Friends vs computer, all against all
of 3 to 8; each army's faction, team, `bk`, cap, `nb`, `nf`, owner, level, commander and `defaultSpec`), `main` against the
copy: all identical (team 1,993, Friends vs computer 995, all against all of 3 to 8 armies 145, 171, 173, 170, 165, 188).
`main` on seed 10071 is the tenth step's run (same game file for these battles), taken from its table.

**The armies** (seven armies; `NKF[7]` value, roster order; caps share 72 by weight, so they move a little with the lineup):

| Nation | `main` (`NKF[8]` values) | **Candidate A (kept)** | Candidate B |
|---|---|---|---|
| Persia | 1.09: 2-1-2-1-1, cap 9-10 | **1.35**: 2-1-2-2-2 (a chariot and an archer more), cap 11-12 | 1.09: as `main` |
| Vikings | 0.84: 1-3-0-1-1, cap 7 | **0.72**: 1-2-0-1-1 (a bondi less), cap 6 | 0.72: 1-2-0-1-1 |
| Others | Macedon 1.05, Athens 0.86, India 1.2, Qin 1.35, Sparta 0.92, Rome 0.96 | same | same |

Between the steps: Persia 1.2-1.3 adds only an archer (2-1-2-1-2), 1.5 a levy as well; the Vikings 0.74 field 1-2-0-2-1
(a bondi for an archer), 0.76-0.80 the same army as 0.84.

**Win rates** (wins / battles; 210 a nation on seed 10071, 105 on the 120 battles of seed 10171; 95% ranges about +/- 5
at 210 and +/- 7 at 105):

| Nation | `main` 10071 | **A 10071** | `main` 10171 | **A 10171** | B 10171 | `main` both | **A both** |
|---|---|---|---|---|---|---|---|
| Macedon | 16.7% | 18.1 | 12.4 | 19.0 | 17.1 | 15.2 | 18.4 |
| Persia | 6.7 | **5.7** | 7.6 | 14.3 | 13.3 | 7.0 | 8.6 |
| Athens | 19.0 | 16.2 | 9.5 | 17.1 | 18.1 | 15.9 | 16.5 |
| India | 8.6 | 12.4 | 11.4 | 16.2 | 8.6 | 9.5 | 13.7 |
| Qin | 9.5 | 9.0 | 9.5 | 6.7 | 7.6 | 9.5 | 8.3 |
| Sparta | 13.3 | 15.7 | 13.3 | 20.0 | 17.1 | 13.3 | 17.1 |
| Rome | 16.7 | **22.4** | 21.0 | 12.4 | **23.8** | 18.1 | 19.0 |
| Vikings | **23.8** | 14.8 | **29.5** | 8.6 | 8.6 | **25.7** | 12.7 |
| Largest gap from 14.3 | 9.5 | 8.6 (Persia) | 15.2 | 7.6 (Qin) | 9.5 (Rome) | 11.4 | **6.0** (Qin) |
| Nations outside +/- 8 | 1 | 2 (Persia 8.6, Rome 8.1) | 1 | **0** | 1 | 1 | **0** |
| Root mean square gap | 5.5 | 4.9 | 6.9 | 4.5 | 5.4 | 5.6 | **3.9** |
| Average length | 5.9 min | 5.9 | 6.0 | 5.8 | 5.9 | | |

- **Candidate A** (Persia 1.35, Vikings 0.72): the Vikings come down on both lists (pooled 25.7% to 12.7). On seed 10071
  Persia stayed low (5.7%) and Rome rose to 22.4, so that list alone had two nations just outside; on the fresh list none
  was outside (largest gap 7.6 against 15.2). Pooled over 360 battles (315 a nation): **no nation outside 14.3 +/- 8,
  largest gap 6.0 against 11.4 on `main`, RMS 3.9 against 5.6**.
- **Candidate B** (the Vikings alone at 0.72, Persia unchanged), fresh list only: largest gap 9.5 (Rome 23.8%), one outside,
  RMS 5.4; worse than A on the same battles, so Persia's step stays.

**Kept: `NKF[7]` persia 1.35, vikings 0.72** (a key of its own for seven armies; every other value as `NKF[8]`).

**Unchanged elsewhere** (the same script, `main` against the kept file): team battles 1,993 of 1,993 and Friends vs computer
995 of 995 identical; all against all of 3, 4, 5, 6 and 8 armies 145, 171, 173, 170 and 188 all identical; seven armies 28
of 165 identical (those with neither Persia nor the Vikings, where only the caps could move and did not).

**Scenarios stored again on purpose** (`npm run test:scenarios -- --update`): exactly `ffa-7-crossroads-fog` (the only
seven-army battle; winner 6 unchanged, 353.1 s to 374.0 s, 58 to 60 units, Persia's men 578 to 646); every other battle
unchanged. Unit checks: `NKF[7]` pinned, `nkfOf(f, 7)` reads it, and the Persian and Viking armies at seven armies.

**Checks** (Linux cloud session): CRLF 5,876 of 5,876 lines; `classic.html` unchanged; `build-check.mjs` passed;
`unit-build.mjs` 53 passed; `npm run test:unit` 65 passed; `t1.mjs 1.1` all passed (Classic identical, 63 s on the busy
machine); `test:relay-unit` 121 passed; `test:scenarios` 40 of 40 after `--update`.

Left: confirm seven armies on a larger paired run (Persia 5.7% and Rome 22.4% on seed 10071; 105 battles a nation on the
fresh list is small); Persia at eight armies (5.0%, the lowest); five armies not run on its own since the first step
(not run here for lack of time: the machine was shared and a seven-army battle took 6 to 15 s).

## All against all: twelfth step, seven armies confirmed, Persia an archer more at eight, five armies measured (issue 88), 15 Dec 2026, branch issue-88-ffa-twelfth on 280debe: kept

Aim (from the eleventh step's "Left"): confirm seven armies on a larger run on fresh seeds; Persia at eight armies was
the lowest (5.0% pooled, target 12.5 +/- 8), so try a Persia-only `NKF[8]` step of one unit, judged on **paired** runs
(the same `ffamix` job lists played with `main` and with the candidate through `run.mjs --game`); a five-army run if
time allowed. Linux cloud session, 4 cores, quiet machine (load 4 from these runs only), 4 workers: about 1 s of wall
time per seven- or eight-army battle (400 eight-army battles in 432 s, 240 seven-army in 208 s, 240 five-army in 201 s).
No draws, none unfinished, no errors in any run.

```sh
node tests/balance/make.mjs ffamix --armies 7 --count 240 --seed 10271   # fresh, main only
node tests/balance/make.mjs ffamix --armies 7 --count 240 --seed 10272   # fresh, main only
node tests/balance/make.mjs ffamix --armies 8 --count 400 --seed 10281   # fresh, main and candidate
node tests/balance/make.mjs ffamix --armies 8 --count 200 --seed 10081   # the tenth step's lists, candidate
node tests/balance/make.mjs ffamix --armies 8 --count 400 --seed 10101   #   (main from the tenth step's table)
node tests/balance/make.mjs ffamix --armies 5 --count 240 --seed 10251   # fresh, main only
node tests/balance/run.mjs <list> --out <res> --workers 4 --game <main or candidate copy>
```

### Seven armies on `main` (report only)

Two fresh lists, 480 battles, 420 a nation (95% ranges about +/- 3.5 pooled; chance 14.3, target +/- 8):

| Nation | 10271 | 10272 | **Both** | 95% range (both) |
|---|---|---|---|---|
| Rome | 18.6% | 20.0 | **19.3** | 15.8-23.3 |
| Sparta | 19.5 | 16.7 | **18.1** | 14.7-22.1 |
| Athens | 19.0 | 15.7 | **17.4** | 14.1-21.3 |
| Macedon | 18.6 | 12.4 | **15.5** | 12.3-19.2 |
| India | 9.5 | 16.7 | **13.1** | 10.2-16.7 |
| Vikings | 14.3 | 11.0 | **12.6** | 9.8-16.1 |
| Persia | 8.6 | 10.5 | **9.5** | 7.1-12.7 |
| Qin | **6.2** | 11.4 | **8.8** | 6.5-11.9 |
| Largest gap from 14.3 | 8.1 (Qin) | 5.7 (Rome) | **5.5** (Qin) | |
| Nations outside +/- 8 | 1 (Qin, just) | 0 | **0** | |
| Root mean square gap | 5.1 | 3.2 | **3.7** | |

The eleventh step's values hold: pooled, no nation is outside, the largest gap is 5.5. Persia and Qin stay the lowest
(both under 10%), Rome, Sparta and Athens the highest. Start places 11.9% (place 0) to 16.7% (place 4); leader at half
time won 55.2%. Average length 5.9 min.

### Eight armies: Persia an archer more (`NKF[8]` persia 1.09 to 1.2)

What each value fields at eight armies (all eight nations; the caps share 72 by weight): 1.09 and 1.15 field 2-1-2-1-1
(cap 8); **1.2** fields **2-1-2-1-2** (an archer more, cap 9), and Persia's larger cap takes one from Sparta, which fields
1-2-1-1-1-0 (cap 6) instead of 1-2-2-1-1-0 (cap 7); 1.25 also costs Macedon a cap; 1.35 fields 2-1-2-2-2. So 1.2 is the
one-unit step with the fewest side effects. Every other army is the same.

Win rates (every nation is in every battle: 200, 400 and 400 a nation; `main` on 10081 and 10101 is the tenth step's
kept candidate B, the same game for these battles):

| Nation | `main` 10081 | **1.2** 10081 | `main` 10101 | **1.2** 10101 | `main` 10281 | **1.2** 10281 | `main` all | **1.2 all** |
|---|---|---|---|---|---|---|---|---|
| Macedon | 15.5% | 12.0 | 14.0 | 14.0 | 10.0 | 12.3 | 12.7 | 12.9 |
| Persia | **4.0** | 13.0 | 5.5 | 16.8 | 8.5 | 11.8 | 6.4 | **14.0** |
| Athens | 17.0 | 17.5 | 19.0 | 13.3 | 16.8 | 14.5 | 17.7 | 14.6 |
| India | 10.5 | 12.0 | 13.0 | 11.0 | 13.5 | 17.0 | 12.7 | 13.6 |
| Qin | 12.0 | 13.5 | 10.8 | 13.5 | 12.3 | 12.3 | 11.6 | 13.0 |
| Sparta | 15.5 | 14.0 | 15.3 | 12.0 | 13.5 | 11.5 | 14.6 | 12.2 |
| Rome | 13.0 | 8.5 | 10.8 | 9.3 | 12.3 | 9.5 | 11.8 | 9.2 |
| Vikings | 12.5 | 9.5 | 11.8 | 10.3 | 13.3 | 11.3 | 12.5 | 10.5 |
| Largest gap from 12.5 | 8.5 | 5.0 | 7.0 | 4.3 | 4.3 | 4.5 | 6.1 (Persia) | **3.3** (Rome) |
| Nations outside +/- 8 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | **0** |
| Root mean square gap | 3.8 | 2.6 | 3.7 | 2.2 | 2.3 | 2.1 | 3.0 | **1.7** |

- On the fresh seed 10281 `main` was already even (largest gap 4.3, Athens; Persia 8.5); the candidate there is 4.5
  (India 17.0), a hair worse, which is well inside the noise of 400 battles (+/- 3.3 a nation). On the tenth step's two
  lists it is clearly better (8.5 to 5.0 and 7.0 to 4.3), Persia leaves the bottom on all three.
- Pooled over the 1,000 paired battles: **largest gap 3.3 against 6.1, none outside against none, RMS 1.7 against
  3.0, Persia 14.0% against 6.4**; Rome is now the lowest (9.2) and Athens the highest (14.6). Same winner in 146 of
  the 400 fresh battles (every battle has Persia, so every battle changes).

**Kept: `NKF[8]` persia 1.2.**

**Unchanged elsewhere** (own script, 4,000 seeded random lineups: team battles of 1 to 4 a side, Friends vs computer, all
against all of 3 to 8; each army's faction, team, `bk`, cap, `nb`, `nf`, owner, level, commander and `defaultSpec`
compared between `main` and the branch): team battles 1,377 of 1,377 and Friends vs computer 1,270 of 1,270 identical;
all against all of 3, 4, 5, 6 and 7 armies 239, 217, 233, 226 and 223 all identical; eight armies 80 of 215 identical
(those without Persia). `NK` is untouched, so team battles are byte-identical.

**Scenarios**: none has seven or eight armies of all against all besides `ffa-7-crossroads-fog` (seven, reads `NKF[7]`),
so `npm run test:scenarios` passed 40 of 40 without `--update`. Unit checks: `NKF[8]` pinned to persia 1.2, and the
eight-army armies of the eight nations (Persia 2-1-2-1-2 cap 9, Sparta 1-2-1-1-1-0 cap 6).

### Five armies on `main` (report only)

The first run of five armies on their own (they share `NKF[6]` with six). Seed 10251, 240 battles, 150 a nation (95%
ranges about +/- 7; chance 20.0, target +/- 8):

| Nation | Rome | Qin | Macedon | Athens | India | Sparta | Vikings | Persia |
|---|---|---|---|---|---|---|---|---|
| Win rate | **32.7%** | 24.7 | 23.3 | 22.0 | 21.3 | 15.3 | **11.3** | **9.3** |
| 95% range | 25.7-40.5 | 18.5-32.1 | 17.3-30.7 | 16.1-29.3 | 15.5-28.6 | 10.4-22.0 | 7.2-17.4 | 5.6-15.1 |

Largest gap 12.7 (Rome), three nations outside 20 +/- 8 (Rome, the Vikings just, Persia), RMS 7.2. Start places 18.3-23.8%;
leader at half time won 55.4%; average length 5.4 min. Five armies would need a key of their own in `nkfOf` (as seven got
in the eleventh step: an exact copy of `NKF[6]` first, then Rome down and Persia up, judged on paired runs).

**Checks** (Linux cloud session): CRLF 5,877 of 5,877 lines; `classic.html` unchanged; `build-check.mjs` passed;
`unit-build.mjs` 53 passed; `npm run test:unit` 65 passed; `t1.mjs 1.1` all passed (Classic identical, 15 s);
`test:relay-unit` 121 passed; `test:scenarios` 40 of 40 (no update).

Left: five armies (three nations out; a key of its own); at seven armies Persia and Qin stay the lowest (9.5 and 8.8%
pooled, inside the target); three armies' last confirmation was seed 9991 (180 a nation).

## All against all: thirteenth step, five armies a key of their own (issue 88), 16 Dec 2026, branch issue-88-ffa-five on ec71c84: kept

Aim (from the twelfth step's "Left"): five armies shared `NKF[6]` with six, and the first five-army run (seed 10251)
left three nations outside 20 +/- 8 (Rome 32.7%, the Vikings 11.3, Persia 9.3). Give five armies a key of their own
(`NKF[5]`, `nkfOf`: `n <= 5 ? 5`), first an exact copy of `NKF[6]`, then Rome down and Persia and the Vikings up,
judged on **paired** runs (the same `ffamix` job lists played with `main` and with each candidate through
`run.mjs --game`). `nf` stays 6 for five armies (`PRESET_F` has keys 3 and 4 only, so nothing reads it). Linux cloud
session, 4 cores, 4 workers: 240 five-army battles in about 3 minutes. No draws, none unfinished, no errors in any run.

```sh
node tests/balance/make.mjs ffamix --armies 5 --count 240 --seed 10251   # the twelfth step's list
node tests/balance/make.mjs ffamix --armies 5 --count 240 --seed 10351   # fresh
node tests/balance/run.mjs <list> --out <res> --workers 4 --game <main or candidate copy>
```

**The copy first.** With `NKF[5]` an exact copy of `NKF[6]`, the 4,000 seeded random lineups (own script: team battles
of 1 to 4 a side, Friends vs computer, all against all of 3 to 8; each army's faction, team, `bk`, cap, `nb`, `nf`,
owner, level, commander and `defaultSpec` compared between `main` and the branch) were identical in every kind and size,
five armies 252 of 252; `main` on seed 10251 gave the twelfth step's table exactly (Rome 32.7% ... Persia 9.3).

What each value fields at five armies (Historical picks scaled; the caps share 72 by weight): Rome 1.12 4-1-1-3-1, 1.04
3-1-1-4-1, **1.0** to 0.96 **3-1-1-3-1** (a hastati less), 0.94 to 0.88 3-1-1-2-1; Persia 1.58 to 1.66 2-1-4-3-3,
**1.7 1-1-5-4-3** (a levy less, a horse and a chariot more), 1.75 2-1-5-3-3 (a horse more), 1.85 2-1-5-4-3; the
Vikings 0.88 and 0.9 2-2-1-1-1, 0.92 and 0.95 2-3-1-1-1 (a bondi more), 0.98 to 1.06 3-2-1-1-1.

Candidates (`NKF[5]`; everything else as `NKF[6]`): **A** Rome 1.0, Persia 1.75, Vikings 0.92; **B** Rome 1.0, Persia
1.7, Vikings 0.92; **D** Rome 1.0, Persia 1.7, the Vikings unchanged (0.88). (C, Rome and the Vikings only, was stopped
after B's runs and not counted.) Win rates, 150 battles a nation per seed, 300 pooled (95% ranges about +/- 4.5 pooled):

| Nation | `main` 10251 | A 10251 | B 10251 | **D 10251** | `main` 10351 | A 10351 | B 10351 | **D 10351** | `main` both | A both | B both | **D both** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Macedon | 23.3% | 20.0 | 22.0 | 20.0 | 23.3 | 22.0 | 22.0 | 26.0 | 23.3 | 21.0 | 22.0 | **23.0** |
| Persia | **9.3** | **39.3** | 22.0 | 22.7 | **8.0** | **29.3** | 18.7 | 20.7 | **8.7** | **34.3** | 20.3 | **21.7** |
| Athens | 22.0 | 15.3 | 14.0 | 16.0 | 24.7 | 19.3 | 16.7 | 18.7 | 23.3 | 17.3 | 15.3 | **17.3** |
| India | 21.3 | 15.3 | 18.0 | 20.0 | 15.3 | 14.7 | 18.0 | 20.7 | 18.3 | 15.0 | 18.0 | **20.3** |
| Qin | 24.7 | 15.3 | 16.0 | 20.7 | 13.3 | 18.7 | 17.3 | 18.0 | 19.0 | 17.0 | 16.7 | **19.3** |
| Sparta | 15.3 | 22.0 | 23.3 | 28.0 | 25.3 | 18.0 | 23.3 | 24.0 | 20.3 | 20.0 | 23.3 | **26.0** |
| Rome | **32.7** | 15.3 | 16.7 | 15.3 | **32.7** | 17.3 | 16.0 | 16.0 | **32.7** | 16.3 | 16.3 | **15.7** |
| Vikings | **11.3** | 17.3 | 28.0 | 17.3 | 17.3 | 20.7 | 28.0 | 16.0 | 14.3 | 19.0 | 28.0 | **16.7** |
| Largest gap from 20 | 12.7 | 19.3 | 8.0 | 8.0 | 12.7 | 9.3 | 8.0 | 6.0 | 12.7 (Rome) | 14.3 (Persia) | 8.0 (Vikings) | **6.0** (Sparta) |
| Nations outside +/- 8 | 3 | 1 | 0 | 0 | 2 | 1 | 0 | 0 | 2 (Persia, Rome) | 1 (Persia) | 0 | **0** |
| Root mean square gap | 7.2 | 7.7 | 4.3 | 3.8 | 7.4 | 4.1 | 3.9 | 3.4 | 6.6 | 5.7 | 4.0 | **3.3** |

- A: Rome down is right (32.7 to 16.3 pooled), but a fifth horse unit takes Persia from 8.7 to 34.3%, far over.
- B: Persia at 1.7 lands at 20.3, but the Vikings' extra bondi takes them to 28.0% on both seeds, right on the edge.
- D: with the Vikings left alone they come to 16.7% (Rome's and Persia's changes alone lift them from 14.3): none
  outside on either seed, largest gap 6.0 against 12.7, RMS 3.3 against 6.6. Sparta (26.0) is now the highest,
  Rome (15.7) the lowest. 436 of the 480 battles changed (every battle with Rome or Persia), 294 winners; average length
  5.3 min against 5.4-5.5. Start places 17.9-23.1%; leader at half time won 52.9%.

**Kept: D, `NKF[5]` = `NKF[6]` with persia 1.7 and rome 1.** The Vikings' candidate (0.92) was not kept.

**Unchanged elsewhere** (the same 4,000 seeded lineups, `main` against the branch): team battles 1,342 of 1,342 and
Friends vs computer 1,225 of 1,225 identical; all against all of 3, 4, 6, 7 and 8 armies 242, 245, 225, 252 and 217
all identical; five armies 59 of 252 identical (those without Rome and Persia, or where neither the army nor the caps
move). `NK` is untouched, so team battles are byte-identical.

**Scenarios**: the five all-against-all scenarios of five armies changed and were rewritten with
`npm run test:scenarios -- --update`: `ffa-clock-03` (winner unchanged; it ended at 353.2 s on `main` and now lasts to the 8:00 clock), `ffa-clock-07`
(winner 4 to 1), `ffa-clock-11` (0 to 3), `ffa-clock-15` (2 to 3), `ffa-clock-19` (0 to 3); the other 35 unchanged.
Unit checks: `NKF[5]` and `NKF[6]` pinned, `nkfOf(f, 5)` reads `NKF[5]`, the five-army armies of the first five nations
(Persia 1-1-5-4-3 cap 17, Athens cap 9) and of India to the Vikings (Rome 3-1-1-3-1 cap 11, `nf` 6).

**Checks** (Linux cloud session): CRLF 5,880 of 5,880 lines; `classic.html` unchanged; `build-check.mjs` passed;
`unit-build.mjs` 53 passed; `npm run test:unit` 65 passed; `t1.mjs 1.1` all passed (Classic identical, 14 s);
`test:relay-unit` 121 passed; `test:scenarios` 40 of 40 after the update; `node tests/online.mjs ffa7` in window-less Chromium (build 1243 linked as 1255) all 18 checks passed
(seven armies, which this step does not change; no script errors).

Every size of all against all is now inside its target on its last run: three armies (seed 9991), four (10041), five
(this step, 10251 and 10351), six (10061), seven (10271 and 10272) and eight (10081, 10101, 10281). Left: five armies
on a larger fresh run (300 a nation here); Sparta at five armies is the highest (26.0%), Rome the lowest (15.7).

## e2e `tablet`: "Halt, Charge, the King's ability" flaky in Chromium (issue 107), 15 Dec 2026, branch issue-107-tablet-flake on 8e76f19 (fix 2b90ba0)

Window-less Chromium only (Playwright 1.65.2 wants Chromium build 1255; the machine has 1243, used through `PLAYWRIGHT_BROWSERS_PATH` pointing at a scratch folder of links; Firefox and WebKit are not installed). The game file is unchanged; only `tests/e2e.mjs` (group `tablet`) changed.

**Reproducing.** On `main` (8e76f19), `node tests/e2e.mjs tablet`: 20 of 20 runs passed with four runs at a time on a quiet machine (51 s a run alone). The reported failure ("buttons: Halt stops the units, ...", 1 in 3 and 1 in 2 runs in the sprint of #106) did not come back in those 20 or in 7 runs under extra load. Under heavy load (other processes plus busy loops, load average 13-16 on 4 cores) the group failed in 13 of 18, 5 of 12 and 2 of 4 runs, always at a step that taps a button: Playwright's `scrollIntoViewIfNeeded` timing out on the order bar's buttons right after "a drag lines up 3 units" (the Halt / Charge / ability step itself) or on `#helpBtn` and `#menuBtn`, and Concede's two taps not ending the battle (`over` still false, `#end` not shown within 10 s).

**Cause.** The test read the game's state 60 ms after `page.touchscreen.tap` returned and assumed the button's click had come by then. The click is not part of the touch: Chromium's gesture detector makes it from the touch and the page receives it as input, which Chromium hands over with a coming frame, while `page.evaluate` is a separate task that can run first. On a quiet machine the click is always there (0 of 30 taps late in a probe, even with the CPU slowed 8 times), but on a loaded one the read can come first: Halt reads `tx` still away from `x`, so the check fails. Three taps in a row, each read at once, make this step the most exposed. The same load stretches `scrollIntoViewIfNeeded`, which waits for a button to stand still over two frames while the page draws the battle, past its 3 s, and stretches the time between Concede's two taps past the button's own 3 s window (`concedeArmT`), so the second tap only re-armed it.

**Fix (test only, no assertion changed).** `tapAt(sel, x, y)` taps and then waits, up to 3 s, until a click has reached the button `sel` (a capture listener on the document records each click's target); if none comes the group stops with "a tap on ... gave it no click within 3 s", so the wait is stricter than before, not looser. `tapEl` scrolls the button into view through the page itself (`scrollIntoViewIfNeeded` of the element) instead of Playwright's stability wait; the wait for the click still proves the tap reached the button. Concede is tapped twice at one spot through `tapAt`. The buttons check names which of halted / charged / ability failed when it fails.

**After the fix (commit 2b90ba0), all with `tablet` in window-less Chromium:**

| Run | Result |
|---|---|
| `node tests/e2e.mjs tablet`, 20 runs, four at a time, machine load average 13-15 from other processes | 20 of 20 passed (75-104 s a run), 49 checks each |
| `PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs` (all groups, while the 20 runs went on) | 139 checks passed in Chromium; failed: Firefox and WebKit (not installed) and T6.3 battle speed 0.974 / 0.906 / 0.806 (the machine was loaded by the four tablet runs); 7 speed targets reported only; 364 s |
| `PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs refresh` alone right after | passed: battle speed 1.000 / 0.999 / 1.001; camera 599 / 605 / 697 reported only |

Not found: why the step failed in the sprint on a machine where the click came late, beyond the load; the failure was never seen here on `main` without heavy load.

## 4 v 4: half-steps, every fourth Macedonian and every fourth Roman army one unit off (issue 24), 16 Dec 2026, branch issue-24-half-steps on 6f2c15c: kept

The owner's answer (16 Dec 2026): fix 4 v 4 so every nation is within 43-57%, with `MAX_UNITS` still 72 (#15). On `main`
two nations were out (Macedon 63.7%, Rome 41.1%, the round-robin of #95 above), and every `NK[8]` step, pick and swap
tried since moved a nation 25-45 points: at 6-7 units an army, one unit is the whole step.

**What changed.** Half-steps (quarter-steps, in the end): within one team of seven or eight armies (team battles and
Friends vs computer; never all against all, never six armies or fewer), every n-th army of a nation plays at another `NK`
value, so a team of four fields some armies of the pick and some one unit off it. `NKH = { macedon: [1.00, 4], rome:
[1.00, 4] }` ([NK, n]), applied in `buildArmies` after the caps and after the uneven-teams bonus (so every army's cap is
the same as before, and the caps still add up to 72); the count is per nation within a team, so only a team's fourth
Macedonian or Roman army changes, and mixed teams with fewer than four keep the full pick. It depends only on the lineup,
so every page builds the same armies. Chosen over picks in `PRESET_N[8]` held as arrays: Rome's step up needs budget (a
velites more), which only `NK` gives; `NKH` does both directions with one rule.

- Macedon (`NK[8]` 1.05): the fourth army of a team at 1.00 fields 1-1-0-0-1-1-1 (a phalanx less); the other three keep
  2-1-0-0-1-1-1.
- Rome (`NK[8]` 0.96): the fourth army at 1.00 fields 3-0-1-3-1 (a velites more) where its cap is 8 (against Athens, India,
  Sparta and the Vikings); against Macedon, Persia and Qin its cap is 7, so all four keep 3-0-1-2-1.

**Tried on the way** (same seeds, only the battles of the nation that changed replayed; the rest are the same armies):

| Try | #95's seeds (2441, 2442) | Fresh seeds (2461, 2462) |
|---|---|---|
| Macedon every second army, Rome every second | Rome 69.0% over its 168 battles (Macedon 44.6) | not run |
| Macedon every second army, Rome every fourth | **every nation in**: Rome 56.5, Persia 55.4, Vikings 53.0, Sparta 51.8, India 47.6, Qin 47.6, Macedon 44.6, Athens 43.5 | Macedon **41.1** out (Rome 55.4, Vikings 54.2, Qin 51.8, Sparta 51.2, Persia 50.6, Athens 49.4, India 46.4); pooled Macedon 42.9 |
| **Macedon every fourth, Rome every fourth (kept)** | every nation in (table below) | every nation in (table below) |

**Round-robins** (`make.mjs rr --size 4 --rounds 6`, 672 battles a pair of seeds, 168 a nation; none drawn or unfinished,
average 4.6-4.7 minutes; south 46.7% and 50.3%). Only battles with a Macedonian or Roman team change; the other battles
were played with the candidate too (the same armies as `main`: 10 of them replayed with `main`'s file gave byte-identical
lines).

| Nation | `main` (#95: 2441, 2442) | **Kept, 2441 + 2442 (95% range)** | **Kept, fresh 2461 + 2462 (95% range)** | Kept, all 1,344 | plain / river / hills (all) |
|---|---|---|---|---|---|
| Macedon | 63.7% | **54.8** (47.2-62.1) | 54.2 (46.6-61.5) | 54.5 | 58.9 / 45.5 / 58.9 |
| Rome | 41.1 | **52.4** (44.9-59.8) | 52.4 (44.9-59.8) | 52.4 | 44.6 / 60.7 / 51.8 |
| Vikings | 54.2 | 52.4 (44.9-59.8) | 51.8 (44.3-59.2) | 52.1 | 54.5 / 45.5 / 56.3 |
| Persia | 53.6 | 53.0 (45.4-60.4) | 49.4 (41.9-56.9) | 51.2 | 48.2 / 54.5 / 50.9 |
| Qin | 45.8 | 47.0 (39.6-54.6) | 51.8 (44.3-59.2) | 49.4 | 38.4 / 68.8 / 41.1 |
| Sparta | 50.0 | 50.0 (42.5-57.5) | 46.4 (39.1-54.0) | 48.2 | 50.9 / 49.1 / 44.6 |
| Athens | 43.5 | 43.5 (36.2-51.0) | 49.4 (41.9-56.9) | 46.4 | 40.2 / 68.8 / 30.4 |
| India | 48.2 | 47.0 (39.6-54.6) | 44.6 (37.3-52.2) | 45.8 | 64.3 / 7.1 / 66.1 |
| Outside 43-57 | **2** (Macedon, Rome) | **0** | **0** | 0 (45.8-54.5) | |

By seed alone (84 battles a nation, +/-10 points): 2441 every nation 45.2-57.1, 2442 Athens 40.5 the only one out, 2461
India 42.9 and 2462 none out (Persia, Athens and India 46.4 to Macedon 56.0). Athens is unchanged from `main` on #95's seeds (43.5, at the
edge); the field still matters more than the nation (India 7.1% at the river, Athens 30.4% in the hills).

**Nothing else changes.** 6,000 seeded lineups (mulberry32 seed 2424; team, Friends vs computer and all against all, 1 v 1
to 4 v 4 and 3 to 8 armies, mixed and same-nation, random levels, handicaps, fields and rematches), each army's budget
share, cap, commander, zone, nation, team and `defaultSpec` compared between `main` and the change: 5,821 identical,
179 different, all of them team or Friends vs computer lineups of seven or eight armies with a team of four Macedonian or
four Roman armies. 24 seeded battles (12 of a 2 v 2 and 12 of a 3 v 3 round-robin of Macedon, Rome and two other nations
each; seeds 2424, 2425) gave byte-identical result lines. The scenarios have no team battle of seven or eight armies and
were unchanged (all 40 passed); T1.1 identical.

## Public games: the list of open lobbies (issue 29), 16 Dec 2026, branch issue-29-public-games on 674c4e3

Linux, 4 cores, window-less Chromium 158 (Playwright 1.65.2). Free-plan figures (100,000 Durable Object requests a day) are
from memory and were not re-checked online in this session.

| Command | Result |
|---|---|
| CRLF check of the game file | every line CRLF |
| `node tests/build-check.mjs`, `node tests/unit-build.mjs` | passed; 53 build tests passed |
| `npm run test:unit` | 66 checks passed |
| `node tests/t1.mjs 1.1` | passed (Classic identical) |
| `npm run test:relay-unit` | 166 checks passed (121 before; group `list`: 45) |
| `npm run test:relay -- --minutes=2 --rooms-minutes=1` | 36 passed, T2.3 failed on p95 34.6 ms against 30 while the full `online.mjs` ran on the same 4 cores (0 lost, 0 out of order, 0 dropped); T2.3 alone afterwards: passed (72,940 messages, p95 14.9 ms) |
| `npm run test:scenarios` (in the coverage run) | all passed |
| `node tests/online.mjs` (Chromium, `PERF_REPORT_ONLY=1`) | 168 checks passed, 0 failed, 7 timing targets missed (T4.2 jumps, T4.3, reported only); `public`: 10 passed |
| `node tests/e2e.mjs` groups solo, input, storage, touch, refresh, menu, muster, orders, endscreen, lesson, tablet, find (Chromium, coverage run) | all passed, 1 speed target missed (reported only); `find`: 10 passed |
| `xvfb-run -a node tests/e2e.mjs perf` (`PERF_REPORT_ONLY=1`) | **T3.6 bytes failed: 152 KB against 150** (main: 150 KB, at the limit; the page grows by 1.7 KB brotli, 109,474 bytes against 107,757); 5 speed targets missed, reported only |
| `npm run coverage -- --quick` (`PERF_REPORT_ONLY=1`) | gate passed: game 91.4%, relay 100%, stand-in 100%, build 97.4%, overall 92.3% |

Review round 1 (PR #115): only the room's owner (its first page) may list it; `unit-relay.mjs` 171 checks. The game's
additions trimmed (shorter texts, one regular expression for the name filter, simpler Find code): page 109,193 bytes brotli
(main 107,757). `xvfb-run -a node tests/e2e.mjs perf --port=8860` (`PERF_REPORT_ONLY=1`): T3.6 **154,718 bytes** with fonts
against the 153,600 limit (main 153,320 as measured by the reviewer): still over by 1,118 bytes; whether the target rises is
the owner's decision.

After merging `main` (#116, turned view; merge commit d40e49d), 16 Dec 2026, same machine: CRLF every line; build-check
passed; unit-build 53; `npm run test:unit` 66; T1.1 passed; relay-unit 171; scenarios 40 passed. `xvfb-run -a node
tests/e2e.mjs` (Chromium, `PERF_REPORT_ONLY=1`): 162 passed; failed only T3.6 bytes and Firefox/WebKit not starting (not
installed here); 3 speed targets missed, reported only. **T3.6: 154,924 bytes** with fonts (menu 111,194) against 153,600,
over by 1,324; `main` (2218a2b) measured the same way: 153,488 (menu 109,758), so the branch adds 1,436 bytes. `node
tests/online.mjs duel team4 ffa7 public`: 74 passed, 1 failed (team4's resume: 1 jump, while another e2e run shared the 4
cores); `team4` alone afterwards: 29 passed, 0 failed. The other games (`team6 team8 takeback watch allyping
clock`): 98 passed, 0 failed, 3 timing targets missed, reported only. `npm run coverage -- --quick`: gate passed, game 91.7%, relay 100%,
stand-in 100%, build 97.4%, overall 92.5%.

### T3.6 target raised to 155 KB, 16 Dec 2026

16 Dec 2026, the owner delegated the decision to the sprint (comment on issue #29, 19:48 UTC): T3.6 goes from 150 KB
(153,600 bytes) to **155 KB (158,720 bytes)**, fonts included (`e2e.mjs` perf, `WEBSITE-PLAN.md`). `main` 153,488-153,569
bytes, #115 155,014 bytes (+1.5 KB, the public games list); splitting it into a second site-only file would add a request
and a script hash for no gain; about 3.7 KB of room left (3,706 bytes on this branch). Only the number changed; the check
is otherwise as before.

Checks on b6ba8ad plus this change, same Linux machine: CRLF on all 5,963 lines; build-check passed; unit-build 53 passed;
`npm run test:unit` 66 passed; T1.1 passed (Classic identical); relay-unit 171 passed; `npm run test:scenarios` 40 passed
(38 s). `PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs perf` (Chromium 158 in a window): all checks passed, 4 speed
targets missed, reported only (T3.1 zoomed in 52.1 frames/s and its slowest 1% 29.9/s, T3.2 at 4 times slower 14.8, T3.3
13.6); **T3.6: 155,014 bytes** with both fonts (menu 111,284) against 158,720: passed; menu usable after 786 ms on a fast
line and 1,594 ms on 1.6 Mbit/s.

### Review round 2: the list's requests throttled, 16 Dec 2026

A reviewer measured 600 Directory requests from one host flicking the Public switch at 30 messages a second for 20 s
(the free plan's 100,000 a day gone in about an hour). Now a room tells the list at most once every 5 s (`DIR.gap`): the
first change at once, later ones wait and only the newest state goes when the 5 s are up (a trailing `setTimeout`); the
owner leaving drops a waiting write and unlists at once, awaited in `webSocketClose`/`webSocketError`; after a 409 (the
list resting) the room sends nothing, heartbeat included, until the next UTC day (kept in the room's memory: a room that
hibernates and wakes may ask once more and get one more 409). The lobby's "Remove from this game" is shown only with
`net.room.link` (the site), as designed. `unit-relay.mjs` group `list`: 591 changes in 20.1 s cost exactly 6 requests
(5 while sending, 1 trailing; at most one per 5 s plus the first and the last), the list then holds the newest state;
switched off within the gap, unlisted by the trailing write; the host leaving within the gap, unlisted at once and
nothing sent later; after a 409, 41 changes over 200 s and an alarm cost nothing, and the next UTC day the room lists
again. The earlier room checks now let the 5 s pass before each look at the list, except "unlisted at once" when the host
leaves and the heartbeat checks.

Same Linux machine, after merging `main` 0d1ff9d: CRLF every line; build-check passed; unit-build 53 passed; `npm run
test:unit` 66 passed; T1.1 passed (Classic identical, 14 s); relay-unit **183 passed** (171 before); scenarios 40 passed
(36 s); `PERF_REPORT_ONLY=1 node tests/online.mjs public duel` (window-less Chromium): 27 passed, 0 failed (`public` 10);
`node tests/e2e.mjs menu --browsers=chromium`: 23 passed.

## Install as an app, solo offline (issue 117), 16 Dec 2026, branch issue-117-install-app on f0340a9

Linux, 4 cores shared with other runs, Playwright 1.65.2 with the installed Chromium (window-less and in xvfb); Firefox and
WebKit are not installed here. Nothing in the game file changed.

| Command | Result |
|---|---|
| CRLF check of the game file | every line CRLF (5,963 of 5,963) |
| `node tests/build-check.mjs` | all build checks passed |
| `node tests/unit-build.mjs` | 71 passed (53 before; group 6, the app: 18) |
| `npm run test:unit` | 66 passed |
| `node tests/t1.mjs 1.1` | passed (Classic identical) |
| `npm run test:relay-unit` | 183 passed |
| `PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs --browsers=chromium` | 171 passed, 0 failed, 5 speed targets missed (reported only); `offline`: 10 passed |
| `PERF_REPORT_ONLY=1 node tests/online.mjs duel` | 16 passed, 0 failed, 1 timing target missed (T4.3, reported only) |
| `PERF_REPORT_ONLY=1 npm run coverage -- --quick` | gate passed: game 91.4%, relay 99.6%, stand-in 100%, build 97.6%, overall 92.3%; every suite passed |
| after shortening `app.js`'s comment: build-check, unit-build, `xvfb-run -a node tests/e2e.mjs offline perf` | passed; 71; 23 passed, 0 failed, 4 speed targets missed (reported only) |

The e2e `offline` group (15 s): the manifest and its three icons served; the service worker registered about 4.8 s after the
check began (registration waits 4 s after `load`) and keeping `/`, the manifest, the icons and both fonts; a controlled
page's `GET /lobbies` still reaches the server; with the context offline and the server stopped, the kept page starts,
both fonts load, Host, Join and Find are off with the note, and a solo Classic battle runs to the end screen with no
errors; back online with a second build served on the same port, the next start shows the new build and the following
offline start shows it from the renewed copy.

**T3.6**: 155,369 bytes with both fonts (menu 111,583; 155,503 before the comment was shortened) against 158,720, passed (`main` 153,488-153,569 in earlier runs). The
worker's script and the files it keeps are fetched only 4 s after `load`, so they are not in T3.6's count.
## Woods: a new battlefield (issue 118), 16 Dec 2026, branch issue-118-woods on f0340a9

`MAPS.woods`: three woods (west, centre, east) in the no man's land between the armies, clear of every deploy zone
(unit check: Classic, team battles 1 v 1 to 4 v 4 and 4 v 3, all against all of 3 to 8). In a wood: speed x0.7 (horse and
chariots x0.5), no charge, no pike wall, half the missile range out of it and into it; with fog, seen only within 250
from outside it. The computer's horse goes round a wood on its way. Everything is guarded by `MAP.woods`, so no other
map changes.

**Classic round-robin on Woods** (computer on both sides at Major, Historical picks, no extras; every ordered pair of the
eight nations twice, 112 battles, 28 a nation, seeds 7000-7111; a scratch script running `startBattle` as the scenarios do,
since the balance tools have no Classic maker): Vikings 82.1%, India 75.0, Rome 64.3, Macedon 60.7, Sparta 42.9,
Athens 39.3, Qin 32.1, Persia 3.6 (1 of 28); mean length 168 s, no draws. The same 112 jobs on the plain: Athens 64.3,
Macedon 60.7, Persia 50.0, Rome 50.0, Qin 46.4, Sparta 46.4, Vikings 42.9, India 39.3 (155 s). Samples of 28 have a 95%
range of about +/- 18 points, but Persia's fall is real: its chariots and horse are halved in the woods and cannot charge
there. With the computer's going round the woods switched off, Persia's 14 battles of one round gave the same 3 of 14 as with
it, so the steering is not the cause. **Not within 40-60%: the gap is reported, not tuned** (four nations out: Vikings,
India, Rome high; Persia, Qin low). A Persian correction for this map (or a pick of its own here) is the next step.

Checks on this branch (Linux, 4 cores, shared machine): CRLF on all 6,005 lines; no test words; build-check passed;
unit-build 53 passed; `npm run test:unit` 73 passed (7 new in group `woods`); T1.1 passed (Classic identical);
relay-unit 183 passed; `npm run test:scenarios` (before adding the three) 40 passed unchanged; `--update` then added
`classic-woods` (winner 0, 135.7 s), `team-2v2-woods-fog` (winner 1, 211.4 s, fog reached), `ffa-4-woods` (winner 0,
343.6 s), and `git diff` of scenarios.json shows only those added. `PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs
--browsers=chromium` (Playwright's Chromium 1243 build, pointed at by a local preload since 1255 is not installed here):
all passed, 6 speed targets missed (reported only, the machine was busy), T3.6 152 KB with both fonts against 155 KB.
`PERF_REPORT_ONLY=1 node tests/online.mjs team4`: all online checks passed, 3 timing targets missed (reported only).
`npm run coverage -- --quick`: its e2e step could not start (port 8790 held by another checkout's run on this shared
machine) and its online duel passed; the same e2e groups were then run by hand with the coverage settings on port 8811
(one speed check, camera speed 578 / 612 / 688 against 10%, missed on the busy machine; everything else passed) and
`npm run coverage -- --report` gave: game 91.5%, relay 99.6%, stand-in 100%, build 97.4%, overall 92.3% (browser reports
23 / 23): **gate passed**.

## Visitor counts in the Worker (issue 30), 16 Dec 2026, branch issue-30-visitor-counts on 2218a2b

(First design, replaced after review below.) Counted in the Worker itself (no script on the page, no cookie, the content policy unchanged): page views (a browser's own load of `/`, `run_worker_first: ["/"]`), rooms opened and friends joined, per UTC day, in one Durable Object `Counts`; `GET /stats` gives the totals.

- Under `wrangler dev` (4.170.0, this computer): `/` through the Worker still carries `_headers` (the same content policy, X-Frame-Options DENY, nosniff, no-referrer); three page loads with `Sec-Fetch-Dest: document` and one without gave views 1 at first (the other two kept in the Worker until a view 10 s later, as designed), two WebSocket pages in room ABCD gave rooms 1, joins 1; `/stats` answered `{"day":"2026-12-16","views":1,"rooms":1,"joins":1}`. A page load through the Worker took 6.5 ms on this computer (curl, local).
- `npm run test:relay-unit`: 153 checks passed (121 before, 32 new in group `counts`, 0.1 s).
- `node tests/build-check.mjs`: all passed, with four new checks (content policy and headers exactly as before apart from the script hashes, no counting code in the page, the About sentence, `run_worker_first` only `/`).
- `node tests/e2e.mjs about` (new, Chromium): 6 checks passed (the dialog at 1366 x 768 and 820 x 600, 2 requests, all to the site, none to `/stats`).
- `npm run coverage -- --quick`: gate passed; game 89.9%, relay 100% (198 lines, the new code included), stand-in 100%, build 97.4%, overall 90.9%. The e2e run had one failure, T6.3's "camera speed the same at every rate" (617 / 697 / 701 map units a second; the window-less shell reaches 124-135 frames a second, not 144); it fails the same way on `main` (2218a2b: 687 / 618 / 697), so it is this computer's timing, not this change.

### Review round 1 (PR #122): the page a static file again, views from `POST /v`, 16 Dec 2026, after merging `main` f0340a9 (#115)

`run_worker_first` is gone: every page load through the Worker would have used the free plan's 100,000 Worker requests a day, and once they ran out the page itself would fail to load. Now the page is a static file again and the site's wrapper script (`wrapper/page.js`) sends one bodyless `POST /v` per load, failures ignored; the Worker answers 204 and counts it. Views waiting in a Worker instance are sent by a `waitUntil` timer at the end of the 10 s window, so none are lost when no later request comes. Counting is inside `try`/`catch`. Migrations v1 Room, v2 Directory, v3 Counts. Same Linux machine, window-less Chromium 1243 under Playwright 1.65.2:

| Command | Result |
|---|---|
| CRLF check of the game file | 5,963 of 5,963 lines |
| `node tests/build-check.mjs` | all passed (the one `POST /v`, the About sentence, no `run_worker_first`, content policy and headers as before) |
| `node tests/unit-build.mjs` | 53 passed |
| `npm run test:unit` | 66 passed |
| `node tests/t1.mjs 1.1` | passed (Classic identical, 15 s) |
| `npm run test:relay-unit` | 226 passed (group `counts` 43, including the quiet case: four views in 10 s then nothing, all four counted) |
| `PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs about perf` | 25 passed; 2 speed targets missed, reported only (T3.2 13, T3.3 13.6 frames/s); `about`: one POST /v per load at both sizes, `/v` aborted or 500 changes nothing; **T3.6: 155,318 bytes** with both fonts (menu 111,588) against 158,720 |
| `PERF_REPORT_ONLY=1 node tests/online.mjs duel` | 17 passed, 0 failed |
| `wrangler dev` by hand | `/` 200 with the full content policy, X-Frame-Options DENY, nosniff, no-referrer; three `POST /v` 204, `GET /v` 405; `/stats` showed views 1 at once and views 3 a minute later with no other request in between (the timer flushed the other two) |
| `PERF_REPORT_ONLY=1 npm run coverage -- --quick` | gate passed, all 9 suites passed (with `find`, `about`, `public`): game 91.4%, relay 99.7%, stand-in 100%, build 97.4%, overall 92.4% |

After merging `main` (#122, visitor counts; merge commit 5d539d3), same machine: CRLF on all 5,963 lines; build-check passed
(its exact content policy check from #122 now carries `worker-src blob: 'self'`, `manifest-src 'self'` and the `/sw.js`
rule); unit-build 71 passed; `npm run test:unit` 66; T1.1 passed; relay-unit 226. The `offline` group sets aside only the
page-view `POST /v` that cannot reach the site while offline (and the console line for it, one each); everything else
still counts. `PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs --browsers=chromium`: 178 passed, 0 failed, 8 speed
targets missed (reported only; other runs shared the 4 cores); `offline` 10 passed, `about` (#122) 10 passed. **T3.6:
155,729 bytes** with fonts (menu 111,943) against 158,720: passed.
`PERF_REPORT_ONLY=1 npm run coverage -- --quick` (every suite passed, `online duel public` among them): gate passed, game
91.4%, relay 99.7%, stand-in 100%, build 97.6%, overall 92.4%.
## Challenges: three solo battles with a goal (issue 119), 16 Dec 2026, branch issue-119-challenges on f0340a9

Linux (cloud machine), window-less Chromium 1243's headless shell (Playwright 1.65.2 asks for 1255, which could not be
installed here; the older shell was given to it under the expected name through `PLAYWRIGHT_BROWSERS_PATH`).

Seeded scenarios (`npm run test:scenarios`), the player's army a stand-in commanded by the computer without handicap, or
holding where it was drawn up (`idle: 0`):

| Scenario | Nation | Seed | Result | Length | Losses (you / others) |
|---|---|---|---|---|---|
| `chal-hill-won` | Macedon | 501 | won (every enemy army broken) | 179.7 s | 696 / 653, 269, 395 |
| `chal-hill-lost` | Macedon, holding | 501 | lost (army broken) | 161.6 s | 1238 / 125, 167, 129 |
| `chal-water-won` | Persia | 502 | won | 268.6 s | 304, 609 / 539, 490 (drowned 247) |
| `chal-water-lost` | Macedon | 502 | lost | 258.8 s | 548, 502 / 391, 667 (drowned 318) |
| `chal-few-won` | Persia | 503 | won (both Kings fled) | 140.6 s | 643 / 398, 223 |
| `chal-few-lost` | Macedon | 503 | lost | 163.2 s | 640 / 284, 320 |

Screening before the seeds were fixed (seeds 1 and 2): Hold the hill, computer-commanded: won 7 of 8 (Macedon, Persia, Rome,
Sparta); holding in place: Macedon lost both, Persia won both. Before the water: Persia won both, Macedon, Rome and the Vikings
lost both. Outnumbered: Persia and the Vikings won both, Macedon and Rome lost both. No battle reached the 6-minute or
12-minute clock, and no 2 v 2 lasted until the Fast flood closed (8:00), though the water drowned 247-318 men: the challenges
are not tuned beyond showing each can be won and lost.

`--update` wrote 46 results; the 40 earlier ones are byte-identical to `main` (compared entry by entry).

Checks on this branch: CRLF on all 6,048 lines of the game file; build-check passed; unit-build 53 passed; `npm run
test:unit` 66 passed; T1.1 passed (Classic identical); relay-unit 183 passed; scenarios 46 passed;
`PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs` (Chromium only, Firefox and WebKit absent): 174 passed, the only fails
"firefox/webkit does not start"; group `challenges` 13 passed (19 s); T3.6 153 KB with both fonts (target 155 KB).

Coverage, quick form (`npm run coverage -- --quick`): port 8790 was held by another checkout's run on this shared machine,
so the e2e Chromium suite could not start inside it; that suite was run by hand with the same environment
(`COVERAGE=1`, `NODE_V8_COVERAGE` and `COVERAGE_DIR` into `coverage/raw`, the same groups plus `challenges`, `--port=8851`)
and the report then made with `-- --report`: game script 92.2%, relay 99.6%, stand-in 100%, build 97.4%, overall 92.9%
(floor 90.9%); the gate passed. In that e2e run the only failed check was T6.3's camera speed (612 / 695 / 694 map units
a second, a speed target this run did not soften with `PERF_REPORT_ONLY`; unrelated). `coverage.mjs`'s quick form now
includes the group `challenges`.

### Review round 1, 16 Dec 2026

- The saved mode: `chalDone` saved the challenge's `KIND` ('team'), so after a reload the menu opened in Team battle. While a
  challenge is on, `savePrefs` now stores the menu's mode (`tutBack.kind`). e2e `challenges` reads the saved `kind` after
  each challenge and reloads the page: 17 passed (20 s), the mode Classic before and after, best results kept.
- The goals themselves: four more scenarios with every army held where drawn up. `chal-hill-won-at-clock` won at 360 s and
  `chal-hill-lost-at-clock` (the player's army south of the standard) lost at 360 s, both on who holds the hill, no man lost.
  `chal-water-won-at-flood` (Persia) won and `chal-water-lost-at-flood` (Macedon) lost at 480 s by the flood's end (2,545
  and 2,532 drowned). The hill's rule now also needs a unit of yours within 300 of the standard. Each result records how it
  ended (`chalBy`): the first five end by a rout, `chal-few-won` by both Kings fleeing. 50 results; the 40 earlier ones are
  byte-identical to `main`.
- Checks: CRLF 6,052 / 6,052; build-check passed; unit-build 53; test:unit 66; T1.1 passed; relay-unit 226; scenarios 50 passed.

### Woods, review round 1: forward camps kept clear of the woods, 16 Dec 2026

The review found that a forward camp (`zoneFor` grows the zone 150 forward) put Classic's zones into the woods (390
grid points of each side's zone, 1 unit of 20 laid out in a wood). Now the woods are 110 deep instead of 150 (band y 890
to 1110) and on Woods a forward camp reaches only as far as its zone stays clear of every wood (`fwdD`: Classic 60, all
against all of four 80 or 150); every other map keeps 150. The unit check covers every zone with and without a forward
camp and every unit a forward camp lays out, in Classic, team battles, Friends vs computer and all against all of 3 to 8.

Checks after the change (merged with main at #122): CRLF on all 6,019 lines; no test words; build-check passed;
unit-build 53 passed; `npm run test:unit` 73 passed; T1.1 passed; relay-unit 226 passed; `npm run test:scenarios` 40
old battles passed unchanged, the three Woods battles rewritten with `--update` (diff only in their entries:
`classic-woods` winner 0, 162.8 s; `team-2v2-woods-fog` winner 1, 205.5 s; `ffa-4-woods` winner 2, 319.9 s);
`PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs menu --port=8831` all passed (26 checks).

Classic round-robin on the new Woods (same 112 jobs, seeds 7000-7111): Vikings 85.7%, India 67.9, Rome 57.1, Macedon
46.4, Sparta 46.4, Athens 42.9, Qin 35.7, Persia 17.9; mean 165 s. Still not within 40-60% (Vikings, India, Persia,
Qin out): reported, not tuned.

Review round 1 (PR #123), 16 Dec 2026, after merging `main` (#124 Woods, #125 Challenges): the `offline` group no longer
clears every error after the `/lobbies` check; it sets aside, by exact text, only that 404 and its console line and
Chromium's ERR_ABORTED reports of the manifest's three icons for the newly controlled page (waiting for them before the
reload did not help: none had started), and checks nothing else is left. build-check passed; unit-build 71; T1.1 passed;
`PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs offline about perf --browsers=chromium`: 36 passed, 0 failed, 2 speed
targets missed (reported only). **T3.6: 158,372 bytes** with fonts (menu 114,586) against 158,720: passed, 348 bytes left.

## Woods balance (issue 126), 16 Dec 2026, branch issue-126-woods-balance on 083cb62

New Classic maker in the balance tools: `node tests/balance/make.mjs classic --maps woods --rounds 4 --seed S` (every ordered
pair of the eight nations' Historical picks, south against north, 56 battles a round; 4 rounds = 224 battles, 56 a nation),
played by `run.mjs` through `classicBattle` (as the scenarios build Classic: `setFactions`, `setMap`, `defaultSpec`,
`startBattle`, the computer on both sides at Major with its handicaps, extras off). Same jobs, same lines.

**Cause.** Seed 126, 224 battles each (Linux, 4 cores; about 2 minutes a run on 4 workers). Every row is the same 224 jobs
played with one change to the game file:

| Game | Rates |
|---|---|
| `main` on Woods | India 76.8%, Vikings 75.0, Macedon 50.0, Qin 48.2, Athens 44.6, Rome 44.6, Sparta 42.9, Persia 17.9 |
| `main`, the same jobs on the plain | Athens 62.5, Persia 55.4, Sparta 55.4, India 50.0, Macedon 48.2, Vikings 46.4, Rome 44.6, Qin 37.5 |
| Woods with no woods at all | Athens 64.3, Persia 51.8, Vikings 51.8, Sparta 50.0, India 48.2, Macedon 48.2, Qin 44.6, Rome 41.1 |
| **Woods without the central wood (kept)** | the same as no woods, battle for battle (224 of 224 position hashes identical) |
| woods 160/170 wide instead of 250/260 | Vikings 76.8, India 64.3, ..., Persia 19.6 |
| horse and chariots slowed as foot (0.7) | Vikings 73.2, India 67.9, ..., Persia 21.4 |
| charges allowed in a wood | India 76.8, Vikings 69.6, ..., Persia 23.2 |
| no missile range lost out of or into a wood | Vikings 76.8, Sparta 60.7, ..., Persia 33.9, Rome 26.8 |
| full range out of a wood ("archers at the edge") | India 78.6, Athens 64.3, ..., Rome 35.7, Macedon 33.9 |
| the above, with elephants slowed as horse, or fighting at 0.7 in a wood (partial runs) | India 71-80, Macedon 32 |
| the above, elephants not hidden by the trees (partial) | India 72.0, Macedon 32.0, Sparta 31.6 |
| missile range 0.75 out of a wood (partial) | India 70.4, Persia 33.3 |
| pike walls kept in a wood (partial) | Vikings 76.5, Persia 16.7 |
| chariots choose targets outside a wood (partial) | Vikings 81.3, Persia 18.2 |
| a smaller central wood, 130 x 80 (partial, 100 battles) | Athens 84.6, Persia 22.2 |
| inner woods at 1000/2200 instead of the centre (partial) | Athens 76.0, Macedon 28.0; smaller at 1100/2100: Athens 68.2, Qin 25.0 |

The central wood is where both armies' centres meet, with Persia's scythed chariots, India's elephants and the main
infantry: chariots and horse lost their charge and half their pace there, the archers behind shot at half range, and the
infantry-heavy Vikings and the elephants (hidden from arrows) gained. No single wood rule, nor any mix tried, brought all
eight within 40-60% while the central wood stayed; with it gone, every nation is where it is on open ground.

**Change**: `MAPS.woods` keeps the west and east woods (340/2860, 1000, 250 x 110) and the rise; the central wood is gone
and the note reads "Two woods on the wings: ...". Map data only (fewer bytes); every rule and every other map unchanged.

**Confirmation** on a fresh seed (1261, 224 battles, 56 a nation): Athens 66.1% (95% 53.0-77.1), Sparta 60.7, Rome 51.8,
Qin 48.2, Vikings 48.2, Persia 44.6, India 41.1, Macedon 39.3; `main` on the same jobs: Vikings 66.1, India 64.3, Macedon
57.1, Rome 53.6, Sparta 53.6, Qin 41.1, Athens 39.3, Persia 25.0. Both seeds pooled (448 battles, 112 a nation): Athens
65.2%, Sparta 55.4, Vikings 50.0, Persia 48.2, Qin 46.4, Rome 46.4, India 44.6, Macedon 43.8. **Not all within 40-60%**:
Athens is out (it wins 62.5% on the plain with seed 126's jobs too, so the gap is Classic's, not the woods'); Sparta 60.7
and Macedon 39.3 sat just outside on the fresh seed alone. Classic outcomes per pair are nearly fixed (most pairs 8-0 or
0-8 over four rounds), so a nation's rate moves in steps of about 14 points with one pair.

**Caveat**: in Classic computer battles the wing woods are never entered (the hashes above), so Woods in Classic now
plays like the plain with one rise unless a player sends men round a wing. Team battles and all against all (wider lines,
the large field) still meet them: scenarios `team-2v2-woods-fog` and `ffa-4-woods` changed (winners unchanged, 1 and 2),
`classic-woods` changed winner (0 to 1, 131.9 s), rewritten with `--update`; the other 50 unchanged.

### T3.6 target raised to 165 KB, 16 Dec 2026

The owner's yes (16 Dec 2026, in the sprint session after the 20:58 UTC sprint): T3.6 goes from 155 KB (158,720 bytes) to
**165 KB (168,960 bytes)**, fonts included (`e2e.mjs` perf, `WEBSITE-PLAN.md`). After #123 (install as an app), #124
(Woods) and #125 (Challenges), `main` (083cb62) sent 158,331 bytes with both fonts (menu 114,545), 389 under the old
target. The time targets, which are what a player feels, held with room: menu usable after about 0.9 s on a fast line
(target 2 s) and 1.4 s on a 1.6 Mbit/s line (target 5 s); each further KB costs about 5 ms on the slow line. Only the
number changed; the check and the time targets are as before.

## e2e `tablet` in WebKit (issue 26), 17 Dec 2026, branch issue-26-tablet-webkit on e572c72

WebKit 27.2 (Playwright 1.65.2, build 2388) and window-less Chromium (build 1243, used through `PLAYWRIGHT_BROWSERS_PATH`
pointing at a scratch folder of links, as in issue 107) on Linux; Firefox not installed. Only `tests/e2e.mjs` changed;
the game file is unchanged. GitHub Actions is off: these session runs stand in for the workflows.

The `tablet` group now runs for each of Chromium and WebKit (`--browsers=` picks). Taps go through `page.touchscreen.tap`
in both. Chromium keeps CDP `Input.dispatchTouchEvent` for the one- and two-finger drags. WebKit has no CDP, so there the
same `touch(type, points)` helper makes touch `PointerEvent`s in the page (`pointerType` 'touch', one `pointerId` a
finger, `isPrimary` for the first): `pointerdown` on the element under the finger, its moves and its lift on that same
element (a touch pointer stays with the element it went down on), bubbling to the game's own listeners on `#c`, `#mini`
and the window. Every check is the same in both browsers. In WebKit the "no mouse event reached the field" check covers
the real taps only, since made-up pointer events never make mouse events.

One timing fault of the test showed in WebKit: 3 of 13 runs stopped with "#orderBtn not on screen" right after the
minimap step (once at 800 x 1100, twice at 1024 x 768): the tap that selects the unit reached the page, but the HUD
shows the order bar's unit buttons only at its next refresh (every 0.15 s of frames, as in issue 83), and the test
asked for the button's box at once. `tapEl` now waits up to 3 s for the button to be shown before tapping it; the
button did appear in every later run, so the selection was never lost. Not a game fault.

| Command (in `site/`) | Result |
|---|---|
| CRLF check of `gaugamela-poc/index.html` | 0 of 6,108 lines without CRLF (file unchanged) |
| `node tests/build-check.mjs` | all build checks passed |
| `node tests/unit-build.mjs` | 71 passed |
| `npm run test:unit` | 73 passed, 0 failed |
| `node tests/t1.mjs 1.1` | 6 of 6 battles the same |
| `npm run test:relay-unit` | 226 passed |
| `node tests/e2e.mjs tablet --browsers=webkit`, 10 runs after the fix | 10 of 10 passed, 49 checks each (phone on its side; 800 x 1100 and 1024 x 768: menu 55 buttons, muster 19, deploy 7, battle 10, end screen 3, all at least 44 px and reached; unit dragged 173 / 135 by finger; second finger zooms 0.26 to 0.52 / 0.33 to 0.66; box selects 9 / 11; pinch 0.60 to 1.20; pan (100, 80); minimap (0.25, 0.50) and (0.75, 0.30); Order tap 100 away, tap attack, line of 3 units 220 long facing 0 degrees; Halt, Charge, ability; 0 mouse events; Concede, "Defeat", Main menu; new battle with Order off; no errors); 21-23 s a run |
| `node tests/e2e.mjs tablet` (Chromium and WebKit), 4 runs after the fix | 4 of 4 passed, 98 checks (49 each); 63-66 s |
| `node tests/e2e.mjs tablet solo input touch --browsers=chromium` (xvfb-run) | all passed (69 s) |
| `node tests/e2e.mjs solo input touch --browsers=webkit` (xvfb-run) | all passed (27 s) |

## Battles started and finished (issue 130), 19 Dec 2026, branch issue-130-battle-counts on 70d3155

Linux (the sprint's cloud machine), window-less Chromium 1255 and WebKit from /opt/pw-browsers; Firefox is not installed there. The game file is unchanged (6,108 lines, all CRLF).

- `node tests/build-check.mjs`: all passed (two new checks: one `fetch('/b?'` with the offline guard and its failure ignored; the page's kinds equal the Worker's `BATTLE_KINDS`; the content policy and headers exactly as before; the new About sentence).
- `node tests/unit-build.mjs`: 71 passed. `npm run test:unit`: 73 passed. `node tests/t1.mjs 1.1`: identical (T1: all passed, 27 s).
- `npm run test:relay-unit`: 238 passed (12 new in `counts`).
- `node tests/e2e.mjs battles about offline --port=8811`: all passed; `battles`: solo Classic to the end 2 requests (started, finished), a rematch left for the menu 1, team, bots and ffa left early 1 each, the lesson and the `water` challenge conceded 2 each, a friend's page 0, every count bodyless and answered by the server; offline a battle to the end sent 0 and 0 after going online again; `/b` aborted or answering 500: the battle plays to its end, no page error.
- Whole `e2e.mjs` (`PERF_REPORT_ONLY=1`, xvfb): every group passed in Chromium and WebKit; Firefox could not start (not installed); `perf` run on its own with the installed full Chromium 1243 (`PLAYWRIGHT_BROWSERS_PATH` pointing at a folder of links): all passed, 3 speed targets reported only; T3.6 155 KB with both fonts (target 165 KB), menu usable after 1,128 ms (fast line) and 1,592 ms (1.6 Mbit/s).
- `node tests/online.mjs team4 --port=8831`: all passed; the host's page sent started, finished, started, finished, started (`online-team`) over its three battles, each friend's page 0.
- `npm run coverage -- --quick`: game 91.3%, relay 99.7%, stand-in 100%, build 97.6%, overall 92.3%; gate passed (the e2e suite's T6.3 camera speed target, 622 / 709 / 697, failed under coverage without `PERF_REPORT_ONLY`; a speed target on a shared machine). Floor raised (`--report --raise-floor`): game 91.3, build 97.6, overall 92.3.
- Review round 1 (merged with main at 09a7976, #143): the counting sentence also on `/about` and in the press kit (new `unit-build.mjs` check, 89 passed); a battle started offline sends no finish later (e2e `battles`: started offline, finished online, 0 requests). `PERF_REPORT_ONLY=1 xvfb-run -a node tests/e2e.mjs battles about aboutpage offline --port=8811`: all passed (68 s). build-check, test:unit 73, T1.1 identical, relay-unit 238: all passed.
