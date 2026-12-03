# Field of Kings on its own website: instructions for all three phases

Written 2 Dec 2026. This file tells a chat **how to carry out** `WEBSITE-PLAN.md`: the order, what each step needs from earlier steps, which test proves it, and where to stop for the owner. `WEBSITE-PLAN.md` stays the brief for **what** to build (steps 1.1 to 3.11, weak points W1 to W6, tests T1 to T8, target numbers). Where the two disagree, say so to the owner; do not pick one silently.

## How to use this file

- Use **one chat per phase**. A phase is long, and each ends at a stop for the owner. Start each chat with: "Read `site/BUILD-INSTRUCTIONS.md`, `CLAUDE.md` and `WEBSITE-PLAN.md`, then carry out Phase N."
- To find where things stand: the steps marked done in `WEBSITE-PLAN.md`, `site/tests/RESULTS.md`, `git log`, and `git status`.
- When a step is finished: mark it done with the date in `WEBSITE-PLAN.md`, write its numbers into `site/tests/RESULTS.md`, and commit. When a phase is finished, update the "Website" section of `CLAUDE.md`.
- If you find something in this file that is wrong or out of date, correct it in the same commit.

## Rules for every chat

- The owner is not a programmer. Write to them in plain language and say what you measured.
- **Ask before anything heavy.** The owner stopped the first chat while it was running tests. `npm test` uses 14 worker threads, about 1.5 GB of memory and four to eight minutes of full processor load; the browser tests take about 20 minutes and the soak test an hour. Before each such run say what it is and how long it takes, and wait for a yes.
- Never edit `gaugamela-poc/classic.html`. Never add, use or commit `Alexander_Win_ISO_EN/`, the zip, `Extracted Assets/` or `tools/`. Use only art made for this game.
- The game stays one self-contained file, `gaugamela-poc/index.html`, and the shared artifact page keeps working from that same file. Everything the website adds lives in `site/`.
- After **every** change to `gaugamela-poc/index.html`, run T1.1 (`node tests/t1.mjs 1.1` in `site/`, ten seconds): Classic must still match `classic.html`. After any change to `frame`, `sendSnap`, `applySnap` or `replicaUpdate`, also run `node tests/t1.mjs 1.4` (fifteen seconds).
- Other chats edit this folder too. Commit only your own changes; never stash, reset or switch branches. Commit to `main` after each finished step. **Never push**: the owner decides when.
- The game is called **Field of Kings**. Keep as they are: the "Plain of Gaugamela" battlefield and history lines, the folder `gaugamela-poc/`, the storage key `gaugamela.prefs`, `classic.html`.
  - Tagline: "Eight nations. One field. Break their line before they break yours."
  - Short description: "Field of Kings is a real-time battle game of the ancient world. Muster an army from one of eight nations, draw up your line, and command it in battles for up to eight players, right in your browser."
- `index.html` has Windows line endings and `.gitattributes` says `* -text`: keep the file byte for byte apart from your change. Do not pass code containing `\n` through a shell heredoc (the backslashes get lost); write scripts with the Write tool and run them.
- The line numbers in `WEBSITE-PLAN.md` are from before the `__stats` code went in (about 48 lines above `frame`). Find code by function name.
- A target in the plan may be changed only with the measured numbers and the reason written beside it.

## What only the owner can do or approve

Ask at the step named, not earlier, and one thing at a time.

| | What | Asked at | If the answer is no |
|---|---|---|---|
| O1 | Each heavy test run | every phase | Run only the quick tests; list what was not run. |
| O2 | Download the font files (Cinzel, Inter; under 1 MB) | 1.5 | The site keeps the Google Fonts link; say so. |
| O3 | Install Playwright and its browsers (1.27 GB on disk, from Microsoft) | 1.10 | Test in the built-in browser; list what stays untested. Phases 2 and 3 cannot finish T4 to T7 without it. *Done 2 Dec 2026: Playwright 1.65.2 in `site/node_modules`. Smart App Control on this computer blocks Playwright's Firefox and its full Chromium; window-less Chromium and WebKit run; real-window tests use the installed Edge (`channel: 'msedge'`). The browsers' folder is stored inside the Claude app's own storage, so Defender cannot scan it in place; scan a copy.* |
| O4 | Install `wrangler`, Cloudflare's tool, with npm (about 100 MB) | 2.1 | Phase 2 cannot start. |
| O5 | Create a free Cloudflare account | before the first deploy | Nothing is deployed; everything else can still be built and tested on this computer. |
| O6 | Approve `wrangler login` in their browser | first deploy | As O5. |
| O7 | **Every deploy** | 1.11, end of Phase 2 (optional), 3.10 | Stop there. |
| O8 | **Every publish to the shared artifact page** | whenever `index.html` has changed and the owner wants the artifact page updated | The artifact page stays on its old version. |
| O9 | Every `git push` | whenever the owner asks | Stay local. |
| O10 | Check the name against trademark registers and domain names | before the site is given to other people | Tell the owner it is still open. |
| O11 | A second computer on another network, then friends, for the real-people tests | 3.10 (T8.2, T8.3) | The link is not given out. |

The plan's five decisions: (1) online play on the site: assumed yes, in the order below; (2) address: free `workers.dev` address first; (3) name: decided, Field of Kings; (4) keep the artifact page: assumed yes; (5) Playwright: ask (O3). The assumed ones can all be undone.

## The whole road, and what connects to what

```
Phase 1  solo page            Phase 2  online works            Phase 3  online smooth
---------------------         ------------------------         ---------------------------
1.3 test tools, T1   ----+    2.1 relay (Worker + Room)  --+   3.1 host runs when hidden
1.4 build script     --+ |    2.2 stand-in for the host  --+   3.2 host keeps true speed
1.5 fonts              | |    2.3 link, copy button        |   3.4 smooth units (friend)
1.6 icon, preview      | |    2.4 bad-connection tools   --+   3.5 no backlog
1.7 phone notice       | |    2.5 tests T2, T4 (good)      |   3.6 connection sign
1.8 About line         | |                                 |   3.7 drop-outs, restarts
1.9 error message      | |                                 |   3.8 leaving, versions
1.10 tests T3, T6, T7  | |                                 |   3.9 daily limit
        |              | |             |                   |   3.10 every test, T8
        v              | |             v                   |            |
  STOP A: deploy 1.11  | |   STOP B: deploy (optional)     |   STOP C: deploy, then real
  (owner: O5 O6 O7)    | |   (owner: O7)                   |   people (O7 O10 O11)
                       | |                                 |
   the build script ---+-+--> puts the stand-in (2.2) in front of the game
   the test tools ------+--> every later phase re-runs T1 and adds to RESULTS.md
                              the bad-connection tools ----+--> every Phase 3 step is judged with them
```

**Building does not wait for deploying.** Stops A, B and C only hold back the deploy itself. If the owner has no Cloudflare account yet, Phase 2 and Phase 3 can still be built and tested on this computer (`wrangler dev` runs the relay locally with no account); only step 1.11, the deploys and T8 stay open.

### The pieces and how they talk

| Piece | File | Talks to | How |
|---|---|---|---|
| The game | `gaugamela-poc/index.html` | whatever `window.claude.use('room')` returns | Three calls: `peers()`, `presence(patch)`, `onPeers(onChange, onClose)`. It asks once, at load. With no `window.claude` the Host and Join buttons stay hidden. |
| The artifact page | the same file, wrapped at publish time | the artifact host's own room | Unchanged. See "Published page" in `CLAUDE.md`. |
| The site's page | `site/dist/index.html`, written by `site/build.mjs` | the stand-in | The build wraps the game and puts the wrapper's scripts in front of the game's script. |
| The stand-in (Phase 2) | `site/room-shim.js` | the relay | One WebSocket to `/room/<id>`. Offers the same three calls, plus `link`. |
| The relay (Phase 2) | `site/worker.js` | every page in a room | A Worker and one Durable Object `Room` per room id. Passes presence patches on; stores nothing. |
| The test numbers | `window.__stats` in the game | tests, and the `?debug=1` overlay | The game fills it every frame. The stand-in writes `rtt`. |
| The tests | `site/tests/` | all of the above | T1 in Node; T2 against `wrangler dev` with scripted players; T3 to T7 in Playwright against the built page on localhost; T8 against the live site. |

Two rules follow from this table. The network messages never change, so an artifact page and a site page of different ages can still read each other. And every change to `index.html` reaches both pages, so every such change is guarded as the plan says (`net.room.link` is absent on the artifact page) and is followed by T1.1.

### Which step fixes which weak point, and which test proves it

| Weak point | Measured so far | Fixed in | Proven by |
|---|---|---|---|
| W1 host's tab hidden freezes the battle | Edge: covered or minimised, the friend's battle ran at 26% (the page never reported hidden); **fixed: 100.6% / 99.6%** | 3.1 | T5.1 |
| W2 slow host means slow motion for all | **fixed:** host 6 times slower, the friend's battle at 99.7-100.2% of true speed | 3.2 | T3.2 |
| W3 units trail on a friend's page | perfect connection: 5.5 map units behind (median), 16.6 for 1 in 20, 33.4 at worst; **after 3.4: 1.1 / 3.4 / 23.9** | 3.4 | T4.1, T4.2 |
| W4 snapshots sent whatever the line carries | host sends 7.5 parts a second at 30 frames a second, not 10; **after 3.5: 10, and a slow friend's news stays 1.2-1.6 s old instead of growing** | 3.5 | T2.5, T4.8 |
| W5 no warning on closing, errors not caught | **fixed** (T5.6, T5.9 pass) | 1.9 (solo), 3.8 (online) | T5.6, T5.9 |
| W6 battle depends on the frame rate | **it does not**, beyond chance (540 battles) | 3.3 is not needed | T1.2, T6.3 |

## Where things stand on 2 Dec 2026

**Update, 3 Dec 2026 (later): Phase 3 is built and tested on this computer up to Stop C** (steps 3.1 to 3.9; 3.3 not needed; new tests T2.8, T2.9 and `tests/trouble.mjs`). Every Phase 3 test passes in short runs; the full run (3.10) waits for the owner's yes, and the deploy, T8 and the name check wait for Stop C. Numbers in `site/tests/RESULTS.md`.

**Update, 3 Dec 2026: Phase 2 is built and tested on this computer up to Stop B** (relay `site/worker.js` under `wrangler dev`, stand-in `site/room-shim.js`, invite link in the game, tests `t2.mjs` and `online.mjs`; results in `site/tests/RESULTS.md`). Fails left for Phase 3, as expected: T2.5 (for 3.5), T2.6 (for 3.7), T4.4 (for 3.4/3.5). Nothing deployed: the owner has no Cloudflare account yet.

**Update, end of 2 Dec 2026: Phase 1 is built and tested up to Stop A** (steps 1.3 to 1.10 committed; results in `site/tests/RESULTS.md`; the section of `CLAUDE.md` called "Website"). Open: 1.1's Cloudflare account and 1.11's deploy (owner, O4 to O7), the name check (O10), Firefox (blocked by Smart App Control). The table below is how the first chat left things and is kept for the record.

Step 1.2 is done and committed. Step 1.3 is built but **not committed and not finished**. Check `git status` first; expected: ` M .gitignore`, ` M gaugamela-poc/index.html`, `?? site/`.

| File | What it is | State |
|---|---|---|
| `gaugamela-poc/index.html` | `window.__stats` and the `?debug=1` overlay: a section just above `// ---------- loop ----------` (`STAT`, `statAcc`, `statFrame`), three small changes in `frame()`, one line each in `setPresence` and `applySnap`. | T1.1 passed with it in. **The overlay has never been looked at in a browser.** |
| `.gitignore` | One added line: `site/tests/out/`. | Done. |
| `site/package.json` | `npm run build`, `npm test`. | Still says "gaugamela-site" and "Gaugamela 331 BC": rename. |
| `site/tests/lib/load.mjs` | Runs the game's script in Node with stand-in `document` and `window`; returns an eval function inside the game's scope. Seeded random numbers. It takes the **last** `<script>` block of the page. | Works. |
| `site/tests/lib/harness.mjs` | Run inside the game's scope: `setupN`, `runBattleN`, `fullSpec`, `timeUpdates`. | Works. |
| `site/tests/lib/pool.mjs` | Worker threads for many battles at once. | Works. |
| `site/tests/lib/room.mjs` | The artifact host's room, in memory, for several game pages in one Node process. Refuses a presence over 4096 bytes. | Works. The start of the "Dec 2026 mock" that step 2.5 asks for. |
| `site/tests/t1-1-classic.mjs` to `t1-4-5-online.mjs` | T1.1 to T1.5. | Each passed when run alone. |
| `site/tests/t1.mjs` | The runner behind `npm test` (`--deep`: T1.2 with 6 seeds; `1.1 1.3`: only those tests). Writes `site/tests/out/t1.json`. | **Never ran to the end as a whole.** |

`t1-4-5-online.mjs` repeats what `frame()` does for the battle and the network, without the drawing. Steps 3.1, 3.2 and 3.4 change `frame()` and `replicaUpdate`: change the test's loop with them.

### Numbers already measured (Ryzen 7 5700X, Node 24.14): write them into `site/tests/RESULTS.md`

**T1.2 frame rate.** 540 battles in 435 s: the 20 battles of `t1-2-framerate.mjs` (ten 2 v 2 on all three fields, ten 8-army all against all), 6 seeds each, at steps of 1/20, 1/30, 1/60 and 1/144 s, plus 60 yardstick battles.

| Step | 2 v 2 length | 2 v 2 men lost | first team wins | 8 armies length | 8 armies men lost |
|---|---|---|---|---|---|
| 1/20 s | 242 s (±9) | 57% | 37% | 417 s (±8) | 67% |
| 1/30 s | 230 s (±9) | 56% | 50% | 419 s (±7) | 67% |
| 1/60 s | 226 s (±10) | 56% | 50% | 420 s (±8) | 67% |
| 1/144 s | 233 s (±9) | 56% | 45% | 405 s (±8) | 66% |

(60 battles per cell; ± is the standard error.) Largest gap between step sizes: 2 v 2 length 7%, losses 2%; all against all length 4%, losses 1%.

Battle by battle against the plan's target, same seed at the four step sizes: length within 10% in 1 of 20 (target 20), losses within 10% in 12 of 20 (target 20), same winner in 7 of 20 (target 17); median spread of length 27%, of losses 8%. The yardstick for chance, the same battles four times at 1/60 s with different seeds: 0 of 20, 11 of 20, 7 of 20; median spread 31% and 9%.

So the plan's battle-by-battle target is missed, and no step size could meet it: another seed alone changes a battle as much. **Change the target in `WEBSITE-PLAN.md`, with these numbers and this reason beside it.** The new target, already coded in `t1.mjs`: averages of length within 15% and of men lost within 10% between the four step sizes for both kinds of battle; battle by battle no worse than the yardstick (median length spread at most 1.5 times it; same-winner count at most 4 below it); every battle finishes.

One real dependence, found by reading and too small to show in the results: in `update`, overlapping units are pushed apart by `Math.min(-g, 30) * 0.25` per step, not per second. Note it under W6.

**T1.1:** 6 of 6 battles identical to `classic.html`, with the `__stats` code in.

**T1.3,** one `update` with 72 units, 8 armies, large field (20,221 steps, three battles): average 0.25 ms, 99 in 100 under 0.74 ms, worst 2.54 ms; at the peak of the fighting average 0.37 ms, worst 0.99 ms. Targets 4 and 10 ms: passed. Eight different nations only reach 68 units (the cap of 72 is shared by budget weight), so the test uses eight armies of one nation.

**T1.4,** 72 units, a battle of 263 s, 2,003 snapshot parts: largest presence the host wrote 3,874 bytes (limit 4,096), none refused; at most 2 parts a round; a unit's news renewed every 0.267 s (target 0.3 s). Passed. The host's timer (`net.snapT -= real; if (net.snapT <= 0)`) is still a hair above zero after three frames, so at 30 frames a second it sends every fourth frame: 7.5 parts a second. Leave it until step 3.5.

**T1.5,** a friend's page with nothing lost: 0 differences from the host at the end; units at most 0.58 map units from their place. Passed.

**Step 1.1, Cloudflare's free plan,** read from the live pages (dated 12 to 25 Nov 2026). The plan's numbers hold; replace its "From memory, not confirmed" paragraph with these:
- Static files: free and unlimited; up to 20,000 files, 25 MiB each.
- Workers Free: 100,000 requests a day, 10 ms of processor time a request, reset at midnight UTC.
- Durable Objects are on the free plan **with the SQLite storage backend only**: 100,000 requests and 13,000 GB-s of active time a day. Past a limit, operations of that kind fail with an error until 00:00 UTC.
- Incoming WebSocket messages are billed 20 to 1; outgoing messages and protocol pings are free; opening a connection is one request.
- Active time is billed at 128 MB whatever the object uses, for as long as it is awake. An object that is idle and can hibernate (the WebSocket Hibernation API) is not billed. One room in battle: 0.128 × 3,600 = 461 GB-s an hour, so about 28 room-hours a day; about 1,800 requests an hour at 10 host messages a second.
- A received WebSocket message may be up to 32 MiB. No limit on connections per object is stated.
- Paid plan: 5 USD a month, with 1 million Durable Object requests and 400,000 GB-s a month.

---

## Phase 1: the solo game, ready for a public address

**Needs:** nothing but this folder. **Gives the later phases:** the build script, the test tools, `RESULTS.md`. **Ends at:** Stop A.

1. **Finish 1.3.**
   - Rename in `site/package.json`.
   - Ask (O1), then run `npm test` in `site/` (about five minutes). T1.1 to T1.5 must pass. If T1.2 misses its limits with 3 seeds, report the numbers; do not loosen the limits without writing why.
   - Write `site/tests/serve.mjs`: a small static server on localhost (Node only). Open the game through it with `?debug=1` in the built-in browser and play a solo battle. The overlay must show sensible numbers and cover nothing important, and `window.__stats` must fill. (Opened as a local file the address has no query string, so the overlay cannot show there.)
   - Write `site/tests/RESULTS.md`. In `WEBSITE-PLAN.md`: 1.3 done; the new T1.2 target with numbers and reason; the two findings (W4 timer, W6 push); the free-plan paragraph corrected; 1.1's pricing check done, the account still open. Commit.
2. **1.4 `site/build.mjs`** (Node, no dependencies) writes `site/dist/index.html`:
   - `<!doctype html>`, `<html lang="en">`, `<head>`, `<body>`; the source's charset, title, description, font link and style go in the head;
   - a viewport tag; no second description (the source has one now);
   - favicon and link-preview tags;
   - `@font-face` rules for fonts in `site/dist/fonts/` in place of the Google Fonts link;
   - `window.__BUILD` (package version plus the short commit hash) set in a script before the game's script; the game shows it in the overlay, and step 3.8 sends it to other pages;
   - fails if the source has a doctype, `<html>`, `<head>` or `<body>` tag, or a test harness;
   - few inline wrapper scripts, because the deploy allows scripts by hash only.
   - A test: the built page holds no test code, and the game's script in it is byte for byte the source's.
3. **1.5 Fonts.** Cinzel 600 and 700, Inter 400 to 700, as `.woff2`, with the SIL Open Font License text. Ask first (O2), saying from where and how big. Check each file (starts with the bytes `wOF2`, sensible size, checksum into `RESULTS.md`).
4. **1.6 Site art, made for this game.** `favicon.svg` in the game's own style (the game draws its emblems itself: `EMBLEM`, `bannerIcon`, `drawBadge`), and a 1200 × 630 preview image from the game's own menu or a battle.
5. **1.7 Phones and small screens,** in the wrapper: on a touch-only device or a window below about 800 × 500, "This game needs a mouse and keyboard" with the preview image; the menu must not be usable behind it.
6. **1.8 About line,** added by the wrapper as a small link on the menu (`#intro .card`): what the game is, that it is an independent original work, that it stores only your menu choices in your browser and uses no cookies or tracking. The game already uses the id `about`; pick another.
7. **The note under the menu buttons.** With no room the game writes "Online play with a friend works on the published page, when you are both signed in." into `#mpNote`. On the site that is wrong, and step 1.11 checks for it. Until Phase 2, the wrapper hides or replaces that note; the game file is not changed for it.
8. **1.9 Errors,** in the wrapper: a script in the head, before the game's, catches `error` and `unhandledrejection` and shows a message with a Reload button. The game counts the error in `__stats.errors` itself. An error inside `frame()` stops the game's loop, so the message is needed.
9. **1.10 Tests** against the built page on localhost: T3, and the solo parts of T6 and T7. Ask about Playwright first (O3) and before each run (O1). The built page must play a full solo battle in every mode (Classic, Team battle, Friends vs computer, All against all, the lesson) with no script errors.
10. **Write-up.** `RESULTS.md`; steps marked done; a short "Website" section in `CLAUDE.md` (how to build, how to test, what `site/` holds, that site and artifact page both come from `gaugamela-poc/index.html`). Commit.

**Stop A.** Tell the owner what is ready, what failed or was not tested, and what they must do: create the Cloudflare account (cloudflare.com; an e-mail address and a password, no card), approve `wrangler login` when asked, and give the go-ahead. With all three, do **1.11**: `npx wrangler deploy` (needs O4 too), the headers (no framing by other sites; scripts by hash, own fonts only), then T8.1's solo part and the check that Host and Join stay hidden and the note does not mention signing in.

## Phase 2: online play on the site, working

**Needs from Phase 1:** `build.mjs` (it will put the stand-in in front of the game), `serve.mjs`, the T1 tests, `lib/room.mjs`, Playwright (O3). **Needs new:** `wrangler` (O4). **Does not need:** the Cloudflare account. **Gives Phase 3:** the relay, the stand-in, the bad-connection tools. **Ends at:** Stop B.

Do the steps in this order; each needs the one before.

1. **2.1 Relay `site/worker.js`,** with `site/wrangler.toml` (or `.jsonc`): static files from `site/dist`, a Durable Object `Room` bound and declared with the **SQLite** backend (the free plan has no other), one object per room id.
   - As the plan says: peer id and everyone's presence on connect; a message is a presence patch, merged by top-level key, `null` clears, passed on to the others; "peer left" on close; nothing written to storage; limits of 12 connections, 4,096 bytes a message, 30 messages a second, own address only.
   - **Decide here, and write the reason into the plan:** whether the room uses the WebSocket Hibernation API. Without it a room is billed for every second a page is connected, lobby and end screen included, and all rooms together get about 28 hours a day. With it an idle room costs nothing, but a woken room has forgotten everyone's presence, so each page must send its whole presence again when asked (step 3.7 builds exactly that for restarts). Check the current Durable Objects pages for what a hibernating socket may keep before deciding.
   - Run it with `npx wrangler dev`. Read the current Workers documentation for the configuration; do not write it from memory.
2. **2.4 (part) Scripted players, TT6:** Node WebSocket clients that act as a host (a 3.4 KB message every 0.1 s) and as friends. Node 24 has a WebSocket client built in; no package is needed. Then **T2.1 to T2.4 and T2.7** against `wrangler dev`. T2.1 is checked call by call against `lib/room.mjs`.
3. **2.2 Stand-in `site/room-shim.js`,** put in front of the game's script by `build.mjs`. What the game expects of it:
   - `window.claude.use('room')` resolves to an object, once, at load. If it resolves to nothing the Host and Join buttons never show, so it must return the object even before any connection exists, and connect when a room id is known (from the address `#K7QD2M`, or when the player clicks Host).
   - `peers()` returns `[{ peer, sameTab, presence }]`, this page included with `sameTab` true.
   - `presence(patch)` returns a Promise (the game calls `.catch` on it).
   - `onPeers(onChange, onClose)`: `onChange` gets `{ peers }`.
   - A peer whose presence has not changed should come back as the same object as last time: the game compares a friend's orders by identity (`g.o !== net.oSeen.get(...)`).
   - `link`: the invite address. Its presence is how the game knows it is on the website.
   - Round trip to the relay every few seconds into `window.__stats.rtt`.
   - The bad-connection settings (TT3: delay, jitter, stalls, bandwidth cap; messages stay in order) on localhost only. The production build leaves that code out, and a test checks it.
4. **2.3 Small changes in `index.html`,** all behind `net.room.link`: "Send this link to your friends" with a Copy button in `renderMp` and `renderMpN`; a page opened from an invite link goes straight to `showJoinList`; the note reads "Online play: host a game and send your friends the link." Remove the wrapper's Phase 1 handling of that note. T1.1 afterwards.
5. **2.4 (rest) TT4:** in a browser test, read the host's page and a friend's page at the same moment and compare where a unit is drawn with where it is. `window.__stats` and the game's own `regs` are readable from Playwright.
6. **2.5 Tests.**
   - The Dec 2026 mock, rebuilt under `site/tests/` and kept: the Classic duel, and eight players 4 v 4 with a rematch, must pass unchanged. `CLAUDE.md` ("Testing", "Online") describes the old page; `lib/room.mjs` and `t1-4-5-online.mjs` are a start.
   - T2 in full (T2.5 and T2.6 may show failures that Phase 3 fixes: record the numbers, mark them "for 3.5" and "for 3.7").
   - T1.4 and T1.5 again.
   - T4 on the **good** connection only.
7. **Write-up** as in Phase 1, with `npm run test:e2e` added to `package.json`.

**Stop B (optional deploy).** The plan lists no deploy step in Phase 2, yet says its result is friends playing through a link. Ask the owner: deploy now to try it with one trusted friend (O7), or wait for 3.10. Either way the link is not given to anyone else before T8.2.

## Phase 3: online play, smooth

**Needs from Phase 2:** the relay under `wrangler dev`, the stand-in with the bad-connection settings, TT4, T4 on the good connection passing. **Ends at:** Stop C.

**The method for every step:** first run the test that measures its weak point, on the four connections of T4 where that applies, and write the numbers down. If the target is already met, leave the code alone and say so. If not, make the fix, run the test again, and write both sets of numbers. Then T1.1, and T1.4 where the step touches the loop.

All game changes are in the online paths (`mode` 'host' or 'guest') or behind `net.room.link`. The host and friend fixes also reach the artifact page on its next publish (O8); the network messages do not change.

| Step | Start by running | Then build | Notes and connections |
|---|---|---|---|
| 3.4 smooth units | T4.1, T4.2 (baseline above: 5.5 / 16.6 / 33.4 map units on a perfect connection) | Two snapshots per unit, drawn about 150 ms behind; carry on toward `tx`, `ty` for half a second when news is late; jump when far out. | Do this first: it is what players see most. Changes `applySnap` and `replicaUpdate`; change `t1-4-5-online.mjs` with them. Its snapshot-age bookkeeping feeds 3.6. |
| 3.5 no backlog | T2.5, T4.8 | The relay keeps only the newest snapshot waiting per friend; the host skips a snapshot when its own line is backed up. | Fix the snapshot timer here too (7.5 parts a second instead of 10), and re-run T1.4. Needs a `bufferedAmount`-style reading from the stand-in. |
| 3.1 host hidden | T5.1 | A timer in a Web Worker drives `update` and `sendSnap` at 30 steps a second while the host's tab is hidden; no drawing. | The deploy's content policy must allow that worker; the artifact page may forbid it, so the game must fall back to today's behaviour without an error. T1.2 shows a fixed 1/30 s step plays the same. |
| 3.2 slow host | T3.2 | In host mode a frame longer than 0.05 s is made up with up to 4 extra `update` steps, dots first. | T1.2 covers this too. Solo and Classic keep today's loop. |
| 3.3 fixed step | T6.3 only | **Nothing**, unless T6.3 disagrees with T1.2. | Mark it "not needed" in the plan with the T1.2 numbers. |
| 3.6 connection sign | (uses 3.4) | A dot by the clock on a friend's page by snapshot age; "Connection is slow" after 3 s of red. | `__stats.snapAge` already exists. |
| 3.7 drop-outs, restarts | T2.6, T5.3 to T5.5, T5.10 | The stand-in reconnects for 10 s with the same peer id and sends its whole presence again; the room keeps a silent peer for 10 s. | If 2.1 chose hibernation, the same "send everything again" answers a woken room. |
| 3.8 leaving, versions | T5.6 to T5.9 | The browser asks before an online battle's page is closed; a newer host tells an older page to reload. | The version is `window.__BUILD` from 1.4, carried in the host's `g`. An artifact page has no version: treat a missing one as "can play", not as old. The Reload message is 1.9's. |
| 3.9 daily limit | T5.11 | The relay refuses clearly; the menu says "Online play is full for today. It is back after midnight UTC." | Solo play must be untouched. |

Then:

- **3.10 Full run** (O1 for each): `npm test`, `npm run test:e2e`, `npm run test:soak`. All green, all numbers in `RESULTS.md`.
- **3.11 Notes:** the "Website" section of `CLAUDE.md` complete (address, build, test, deploy, what the relay does, the measured numbers).

**Stop C.** Tell the owner what passed and what did not. With their go-ahead (O7): deploy, then T8.1. Then the tests only people can do (O11): T8.2, two computers on different networks, one on Wi-Fi, overlay on; T8.3, as many friends as can be gathered; T8.4 the day after, the requests used on Cloudflare's dashboard against the estimate. **Only after T8.2, and after the name check (O10), is the link given to other people.** If the owner wants the artifact page to get the Phase 3 fixes, that is a separate publish with its own yes (O8).

## Done means

- **Phase 1:** `npm test` passes; the built page plays a full solo battle in every mode with no script errors; results written down; steps marked done; "Website" section in `CLAUDE.md`.
- **Phase 2:** the Dec 2026 mock passes unchanged; T2.1 to T2.4 and T2.7 pass; T1 passes; T4 passes on the good connection; an invite link opened in a second browser window on this computer joins the game.
- **Phase 3:** every test in `WEBSITE-PLAN.md` passes or has its target changed with numbers and a reason; the owner has the list of what the tests cannot show (real distance, real Safari and Macs, many rooms at once, how it feels).

At the end of every phase, tell the owner three things: what is ready, what failed or was not tested, and exactly what they must do next.
