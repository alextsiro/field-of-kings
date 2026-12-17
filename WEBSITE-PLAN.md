# The game on its own website: build brief

This brief is for a session that puts `gaugamela-poc/index.html` on a public website. **Read `CLAUDE.md` first.** Its ground rules all apply:
- The game stays one self-contained file, and the shared artifact page keeps working from that same file.
- Use only art made for this game, never the original game's assets.
- Never edit `classic.html`. Classic must keep matching it.
- Ask the owner before anything goes public: the first deploy, every later deploy, and every publish to the shared page.

Written 2 Dec 2026. The owner gave the go-ahead to build on 2 Dec 2026; `site/BUILD-INSTRUCTIONS.md` says how, phase by phase. Steps marked *Done* below are built.

The site will be played over the internet by people on different computers and connections, so the tests in "Tests for smooth play" are part of the work, not an extra. No phase is done, and nothing is deployed, until its tests pass.

## Where things stand

- The game is one 304 KB file with no build step. Solo play needs nothing from a server, so any static host can serve it today.
- Online play is the only part tied to the artifact host. The game asks for `window.claude.use('room')` once at load ([index.html:4162](gaugamela-poc/index.html:4162)) and then uses three calls: `room.peers()`, `room.presence(patch)` and `room.onPeers(onChange, onClose)`. A peer is `{peer, sameTab, presence}`. Without `window.claude` the Host and Join buttons stay hidden. A website therefore needs its own small relay that offers the same three calls.
- Controls are mouse and keyboard only (`mousedown`, right-click, wheel, keys). There are no touch handlers, so the game does not work on phones or tablets. *Since 14 Dec 2026 (#26) the game also takes touch (tap, drag, two fingers, an Order toggle), and tablets get the game; phones keep the notice.*
- The file has no `<!doctype>`, `<html>`, `<head>` or `<body>` tags. The shared artifact page gets them from a wrapper added at publish time (see "Published page" in `CLAUDE.md`). A website needs them added too.
- Fonts (Cinzel, Inter) load from Google Fonts.
- Node 24, npm 11 and git 2.45 are installed. The GitHub command-line tool `gh` is not.
- The project is on GitHub as a private repository, `alextsiro/field-of-kings` (remote `origin`, branch `main`, first pushed 2 Dec 2026). Push only when the owner says so.

### Weak points for online play, found by reading the code

The tests below measure each one, and each has a fix planned in Phase 3. Measured so far (2 Dec 2026, `site/tests/RESULTS.md`): W3 on a perfect connection, 5.5 map units behind (median), 16.6 for 1 in 20, 33.4 at worst. W4: the host sends 7.5 snapshot parts a second at 30 frames a second, not 10, because its timer (`net.snapT -= real; if (net.snapT <= 0)`) is still a hair above zero after three frames; fix it in 3.5. W6: **not a weak point**: across 540 battles the step size changes battles no more than chance does (T1.2). One real dependence, too small to show: overlapping units are pushed apart by `Math.min(-g, 30) * 0.25` per step, not per second.

| | Weak point | Where | What a player would see |
|---|---|---|---|
| W1 | The host's page runs the battle inside `requestAnimationFrame`, which browsers stop when the tab is hidden or the window is minimised. | [index.html:2884](gaugamela-poc/index.html:2884) | The host looks at another tab and the battle freezes for everyone. |
| W2 | A frame's time step is capped at 0.05 s. | [index.html:2851](gaugamela-poc/index.html:2851) | If the host's computer drops below 20 frames a second, the battle runs in slow motion for everyone. |
| W3 | A friend's page slides each unit toward its latest snapshot position. There is no buffer and no prediction. | [index.html:3725](gaugamela-poc/index.html:3725) | Units trail the real battle, and uneven delivery shows as stutter. With two snapshot parts a unit gets news only every 0.2 s. |
| W4 | The host sends a snapshot part every 0.1 s whatever the connection can carry. | [index.html:2874](gaugamela-poc/index.html:2874) | On a slow line the snapshots queue up and the friend falls further and further behind. |
| W5 | Nothing warns before the page is closed, and script errors are not caught. | whole file | A host who closes the tab by accident ends the battle for everyone; an error leaves a frozen page with no message. |
| W6 | The battle's speed may depend on the screen's refresh rate, since `update` runs once a frame with that frame's time. | [index.html:2872](gaugamela-poc/index.html:2872) | Battles could play out differently on a 144 Hz screen than on a 60 Hz one. Unknown until tested. |

## Recommendation

Host the page and the relay together on **Cloudflare Workers** (free plan): static files for the page, and one Durable Object per game room for online play. One account, one deploy command, a free `<name>.workers.dev` address at once, and a custom domain can be added later.

Why this and not the others:
- **GitHub Pages or Netlify**: fine for solo play, but they cannot run the relay, so online play would need a second service.
- **Peer-to-peer (WebRTC, PeerJS)**: no server of our own, but roughly one connection in ten fails without a paid relay, and signalling would depend on someone else's free server.
- **Supabase or Firebase realtime**: work, but add an SDK and keys to the page, and Supabase pauses idle free projects.

The relay keeps the game's network protocol exactly as it is, so everything tested in Dec 2026 (eight players, snapshot parts, pings, rematch) carries over.

### Free-plan numbers (read from Cloudflare's live pages, dated 12 to 25 Nov 2026, in step 1.1)

- Static files: free and unlimited; up to 20,000 files, 25 MiB each.
- Workers Free: 100,000 requests a day, 10 ms of processor time a request, reset at midnight UTC.
- Durable Objects are on the free plan **with the SQLite storage backend only**: 100,000 requests and 13,000 GB-s of active time a day. Past a limit, operations of that kind fail with an error until 00:00 UTC (solo play is unaffected).
- Incoming WebSocket messages are billed 20 to 1; outgoing messages and protocol pings are free; opening a connection is one request.
- Active time is billed at 128 MB whatever the object uses, for as long as it is awake. An object that is idle and can hibernate (the WebSocket Hibernation API) is not billed. One room in battle: 0.128 × 3,600 = 461 GB-s an hour, so about 28 room-hours a day; about 1,800 requests an hour at 10 host messages a second.
- A received WebSocket message may be up to 32 MiB. No limit on connections per object is stated.
- Paid plan: 5 USD a month, with 1 million Durable Object requests and 400,000 GB-s a month.

That is plenty for friends and far too little for a popular public site.

## Decisions for the owner

1. **Online play on the site, or solo only at first?** Recommended: both, in the order below.
2. **Address.** Free: `<something>.workers.dev`. Own domain: about 10-15 € a year, bought by the owner (Cloudflare sells them at cost). Recommended: start free, buy a domain once the site works.
3. **Site name: decided, "Field of Kings"** (2 Dec 2026; it was "Gaugamela 331 BC"). The name was checked by web search only. Trademark registers and domain names were not checked: do both before the site goes public. The site must not use the 2004 game's title, logo or box art, and should say it is an independent, original game.
4. **Keep the artifact page?** Recommended: yes. It costs nothing, and both pages come from the same file.
5. **Test browsers.** The browser tests need Playwright, which downloads its own copies of Chromium, Firefox and WebKit (about 400 MB, from Microsoft's servers). Recommended: yes; it is the only way to test Firefox and a Safari-like browser on this computer.

Only the owner can do these: create the Cloudflare account, approve `wrangler login` in the browser, and buy a domain.

## Tests for smooth play

All tests live in `site/tests/`, never in `gaugamela-poc/`, and the build never puts them in the page. They are kept and run again before every deploy (the earlier throwaway test pages were deleted after use; these are not).

- `npm test`: groups T1 and T2, a few minutes.
- `npm run test:e2e`: groups T3 to T6, about 20 minutes.
- `npm run test:soak`: group T7, about an hour.
- `npm run test:live`: group T8, against the deployed address.

Results go into `site/tests/RESULTS.md` with the date, the build's version number and every measured number.

The targets below are first proposals. After the first run, a target may be changed only with the measured numbers and the reason written next to it.

### Test tools to build first

- **TT1 Numbers from the running game.** A read-only object `window.__stats`, filled every frame: frames a second, time spent in `update` and in `render`, snapshots received a second, age of the newest snapshot, round-trip time to the relay, bytes sent and received a second, script errors caught. It costs nothing when unused.
- **TT2 Overlay.** `?debug=1` shows those numbers in a corner of the screen. Players can turn it on to report a problem.
- **TT3 A bad connection on demand.** The website stand-in for the artifact host (step 2.2) takes test settings on localhost only: delay, jitter, a stall of N seconds every M seconds (what a lost packet looks like on a WebSocket), and a bandwidth cap. Messages stay in order, as on a real connection. The production build leaves this code out, and a test checks that.
- **TT4 Truth to compare with.** In browser tests the script can read both the host's page and a friend's page, so it can compare where the friend's page draws a unit with where the unit really is at that moment.
- **TT5 Battles without a screen.** The Node loader described in `CLAUDE.md` (the game's script run with stand-in `document` and `window`), rebuilt inside `site/tests/` with seeded random numbers.
- **TT6 Scripted players.** Node WebSocket clients that behave like a host (a 3.4 KB message every 0.1 s) and like friends (an order now and then), for testing the relay without browsers.

### T1 The battle itself (Node, no browser)

| | Test | Target |
|---|---|---|
| T1.1 | Classic still matches `classic.html`: 6 seeded battles, as in `CLAUDE.md`. | Identical length, winner, losses and position hash. |
| T1.2 | The same 20 seeded battles (2 v 2 and 8-army all against all) run with time steps of 1/20, 1/30, 1/60 and 1/144 s (W6). | **Changed 2 Dec 2026:** averages of battle length within 15% and of men lost within 10% between the four step sizes, for both kinds of battle; battle by battle no worse than chance (median length spread at most 1.5 times that of the same battles at one step size with other seeds; same winner in at most 4 battles fewer); every battle finishes. *Was:* each battle within 10% in length and losses, and the same winner in 17 of 20. *Why:* no step size can meet that, because the same battle at one step size with another seed differs just as much: 0 of 20 within 10% in length, same winner in 7 of 20 (540 battles; numbers in `site/tests/RESULTS.md`). |
| T1.3 | Cost of one `update` with 72 units on the large field, 8 armies, all in contact. | Average 4 ms or less, worst 10 ms or less on this computer. |
| T1.4 | Every snapshot of a 72-unit battle, start to end. | No part over 4096 bytes; a full round of parts within 0.3 s. |
| T1.5 | A friend's page fed the host's snapshots with nothing lost. | At the end, every unit's men, state and position equal the host's. |

### T2 The relay (local `wrangler dev`, scripted players)

| | Test | Target |
|---|---|---|
| T2.1 | Join, leave, presence merge, `null` clears a key, a late joiner gets everyone's presence. | Exactly what the artifact's room does, checked call by call against the mock used in Dec 2026. |
| T2.2 | Eight scripted players, the host at 10 messages a second, for 20 minutes. | Nothing lost, nothing out of order; delay added by the relay 30 ms or less for 95 of 100 messages. |
| T2.3 | Ten rooms at once, eight players each, 5 minutes. | Same targets; no message reaches the wrong room. |
| T2.4 | A message over 4096 bytes, 100 messages in a second, a 13th connection, a connection from another website. | Each refused; the other players notice nothing. |
| T2.5 | One friend who reads slowly (bandwidth cap 20 KB a second) (W4). | The other players' delay stays within target; the slow friend gets the newest snapshot, not a growing queue of old ones. |
| T2.6 | The relay is restarted during a battle, as happens on every deploy. | All pages are back in the room within 10 s with the same peer ids, and the battle goes on. |
| T2.7 | A room left empty. | Gone within a minute; nothing stored. |

### T3 Speed of drawing (browser)

Measured in an 8-army, 72-unit battle on the large field, at the starting zoom and zoomed fully in on the melee.

| | Test | Target |
|---|---|---|
| T3.1 | Window 1920 × 1080. | 55 frames a second or more on average; the slowest 1% of frames no slower than 30 a second; `update` plus `render` 8 ms or less, so a computer half as fast still reaches 60. |
| T3.2 | Processor slowed 4 times and 6 times (Chromium's built-in throttle). | 4 times: 30 frames a second or more, and soldiers switch to dots by themselves (`dotZoom`) **when drawing takes over 16 ms a frame** (changed 2 Dec 2026: the game switches only then; at 4× drawing took 3.9 ms, at 6× 7.0 ms, so there was nothing to switch for). 6 times: the battle still runs at true speed for everyone (W2). |
| T3.3 | A high-density screen: 2560 × 1440 at pixel ratio 2. | 45 frames a second or more. |
| T3.4 | Window 1366 × 768 and 1024 × 768. | 55 or more; no overlapping panels (as measured in Dec 2026). |
| T3.5 | Fog of war and the minimap on and off. | Neither costs more than 2 ms a frame. |
| T3.6 | Loading the page on a fast line and on a 1.6 Mbit/s line. | Menu usable within 2 s and 5 s; 165 KB (168,960 bytes) or less sent, fonts included (raised from 150 KB to 155 KB on 16 Dec 2026, a decision the owner delegated to the sprint: the public games list of #29 adds about 1.5 KB; then to 165 KB the same day, the owner's yes, after Woods, Challenges and the app left 389 bytes; the time targets still hold with room: 0.9 s and 1.4 s). |

### T4 What a friend sees over a real connection (browser, two to eight pages, TT3 and TT4)

Each test runs a 2 v 2 and a 4 v 4 on these connections: **good** (20 ms delay), **average** (80 ms, jitter 20), **poor** (200 ms, jitter 60, a 1 s stall every 30 s), **bad** (400 ms, jitter 100, a 2 s stall every 20 s).

| | Test | Target |
|---|---|---|
| T4.1 | Distance between where the friend's page draws a moving unit and where it really is (W3). | Half of all samples within 15 map units on good and average, 40 on poor. On bad: the battle stays playable and the connection sign (3.6) shows red. |
| T4.2 | Smoothness: the largest move of any unit between two frames. | Never more than 3 times what its top speed allows, except a flank march arriving. No unit moves backwards while marching forwards. |
| T4.3 | Age of the newest snapshot. | 95 of 100 under 250 ms on good, 350 on average, 600 on poor. It must not grow over a 10-minute battle. |
| T4.4 | Time from a friend's order to the unit visibly obeying. | The order marker shows in the same frame. The unit turns within twice the delay plus 200 ms. |
| T4.5 | Orders given during a stall. | All arrive, once, in the order given; none lost. |
| T4.6 | Men lost, morale, routs, volleys, the clock, objectives, the countdown, the end screen and the battle report on every page. | Equal to the host's within one snapshot round; the report identical once the battle is over. |
| T4.7 | Bandwidth per friend, 72 units. | 40 KB a second or less. |
| T4.8 | A friend on a 1 Mbit/s line (W4). | Snapshot age steady over 5 minutes. |

### T5 Things that go wrong in real play (browser)

| | Test | Target |
|---|---|---|
| T5.1 | The host hides the tab for 60 s, then minimises the window for 60 s (W1). | The battle goes on at true speed for the friends the whole time. |
| T5.2 | A friend hides the tab for 30 s and comes back. | The right picture within 1 s; no pile of old messages and banners. |
| T5.3 | A friend's connection drops for 5 s. | Reconnected; the army is still theirs; units settle within 2 s. |
| T5.4 | A friend's connection drops for 15 s. | The army goes to the computer at Major and the others see a message; the friend's page says what happened and offers the main menu. |
| T5.5 | The host's connection drops for 5 s, and for 15 s. | 5 s: the battle carries on for everyone. 15 s: every friend gets "The host has left" within 20 s. |
| T5.6 | The host reloads or closes the page during a battle (W5). | The browser asks for confirmation first. If confirmed, friends get the message as in T5.5. |
| T5.7 | A friend joins by invite link while a battle is running, and a ninth person opens the link. | Both get a clear message, and the battle is not disturbed. |
| T5.8 | Pages of two different versions meet (step 3.7). | "Reload the page to play together", not a broken battle. |
| T5.9 | A script error is forced on a friend's page and on the host's page (W5). | A visible message with a Reload button, and the error is counted in `__stats`. |
| T5.10 | The computer sleeps for a minute and wakes. | Same results as a dropped connection of that length. |
| T5.11 | The daily free limit is reached (the relay is told to pretend). | The menu says online play is full for today; solo play works. |

### T6 Browsers and input (Playwright: Chromium, Firefox, WebKit)

| | Test | Target |
|---|---|---|
| T6.1 | Menu, muster, deploy, a solo battle and an online 2 v 2 in each of the three browsers, and mixed (a Chromium host with Firefox and WebKit friends). | All complete with no script errors; T4.1 to T4.4 on the average connection hold in every mix. |
| T6.2 | Right-click and right-drag, wheel zoom, Ctrl + wheel, Space, Alt-click, Shift + 1-9, double-click. | Each does its job in the game, and the browser does not open a menu, zoom the page or scroll. |
| T6.3 | Screen refresh of 30, 60 and 144 a second. | Same battle speed (with T1.2), same camera speed. |
| T6.4 | Saved menu choices with storage allowed, blocked and full. | Kept across a reload when allowed; today's defaults and no errors otherwise. |
| T6.5 | A touch-only device, 375 × 812. | The "needs a mouse and keyboard" notice, not a menu that cannot be used. |

WebKit on Windows is close to Safari but not the same. A real Mac, or an iPad with a keyboard and mouse, can only be covered in T8.

### T7 Long play (soak)

| | Test | Target |
|---|---|---|
| T7.1 | Ten online rematches in a row, 4 v 4, computer orders standing in for people. | Memory growth under 20% from the second battle to the tenth; frames a second unchanged; no errors. |
| T7.2 | One solo battle left running on the end screen for 30 minutes. | Memory steady; processor use low. |
| T7.3 | An online lobby left open for 30 minutes before the start. | Everyone still connected; the battle starts normally. |

### T8 On the live site, after each deploy

| | Test | Target |
|---|---|---|
| T8.1 | An automatic smoke run: the page loads, a solo battle starts, two scripted players meet in a room and exchange 1,000 messages. | Everything passes; round trip to the relay recorded. |
| T8.2 | A real battle between two computers on different networks, overlay on, one of them on Wi-Fi. | T4.3 and T4.4 for the average connection hold; both players call it smooth. |
| T8.3 | A real battle with as many friends as can be gathered, at least one far away or on a phone hotspot. | Numbers from every overlay written into `RESULTS.md`. This is the only test of real distance, and the only one with people instead of scripts. |
| T8.4 | The day after: requests used, as shown on Cloudflare's dashboard. | Matches the estimate in "Free-plan numbers" within a factor of two; if not, correct the estimate and the daily-limit message. |

## Phase 1: the solo game on a public address

Result: anyone with the link can play against the computer. The game file changes only by the test numbers (TT1, TT2).

- **1.1 Account and limits.** Owner creates a free Cloudflare account. Read the live Workers and Durable Objects pricing pages and correct the numbers above. *Pricing check done 2 Dec 2026 (numbers above); the account is still to be created.*
- **1.2 Version history (done 2 Dec 2026).** The project folder is a git repository. Its `.gitignore` excludes `Alexander_Win_ISO_EN/`, `Alexander_Win_ISO_EN.zip`, `Extracted Assets/` and `tools/` (the original game's material must never be committed or uploaded), plus `node_modules/` and `site/dist/`. Commit after each finished step. No remote is needed to deploy.
- **1.3 Test tools** TT1, TT2 and TT5, then test group T1. T1.2 comes first: if battles depend on the frame rate, that has to be known before anything else is built. *Done 2 Dec 2026: `window.__stats`, the `?debug=1` overlay, the Node loader in `site/tests/lib/`, `site/tests/serve.mjs`; `npm test` passed (T1.1 to T1.5), numbers in `site/tests/RESULTS.md`.*
- **1.4 Build script** `site/build.mjs` (Node, no dependencies). It reads `gaugamela-poc/index.html` and writes `site/dist/index.html`:
  - wraps it in `<!doctype html>`, `<html lang="en">`, `<head>` and `<body>`;
  - adds a viewport tag, a description, a favicon and link-preview tags (title, description, image);
  - swaps the Google Fonts link for fonts served by the site;
  - writes a version number into the page;
  - fails if the source contains a test harness or a doctype, so the same checks protect the artifact publish.
  - *Done 2 Dec 2026: `site/build.mjs`, wrapper parts in `site/wrapper/`, files copied from `site/static/`; also writes `dist/_headers` (content policy with the inline scripts' hashes, no framing). `node tests/build-check.mjs`: 17 checks.*
- **1.5 Fonts on the site.** Cinzel and Inter are under the SIL Open Font License, so the site can serve its own `.woff2` copies. This avoids sending every visitor's IP address to Google, which matters under EU privacy law. Downloading the font files needs the owner's yes, and they get checked before use. *Done 2 Dec 2026 (owner's yes): `site/static/fonts/`, checksums in `site/tests/RESULTS.md`.*
- **1.6 Site art, made for this game:** `favicon.svg` and a 1200 × 630 preview image taken from the game's own menu or a battle. *Done 2 Dec 2026: the game's crown emblem; `preview.jpg` (85 KB) from a real battle.*
- **1.7 Phones and small screens.** A notice in the wrapper, not in the game: on a touch-only device or a window below about 800 × 500, show "This game needs a mouse and keyboard" with the preview image. *Done 2 Dec 2026; the page behind it is inert.*
- **1.8 About line.** A small link on the menu, added by the wrapper: what the game is, that it is an independent original work, that it stores only your menu choices in your browser and uses no cookies or tracking. *Done 2 Dec 2026: "About this game" opens a dialog. Also done: on the site, the note under the menu buttons reads "Online play is not on this site yet." in place of the published page's text.*
- **1.9 Leaving and errors (W5), solo part.** A caught script error shows a message with a Reload button. *Done 2 Dec 2026.*
- **1.10 Tests** T3 and the solo parts of T6 and T7 against the built page on localhost. *Done 2 Dec 2026 (`npm run test:e2e`, `npm run test:soak`; numbers in `site/tests/RESULTS.md`): all pass in Chromium and WebKit except T3.6 (152 KB with both fonts, 2 KB over; the menu alone 78 KB). T7.2 soak (30 minutes on the end screen): memory and page steady, no errors, but the page uses 32.6% of one core against 15%, because the field is still drawn at the screen's full rate behind the end screen. Firefox not tested: Windows' Smart App Control blocks Playwright's Firefox build on this computer. T3 ran in Edge for the same reason.*
- **1.11 Deploy** with `npx wrangler deploy` after the owner's go-ahead. Headers: no framing by other sites, and a content policy that allows only the page's own script (by hash) and its own fonts. Then T8.1 (solo part), and a check that the Host and Join buttons stay hidden and the note under them does not mention signing in.

## Phase 2: online play on the site, working

Result: friends play together through an invite link, with no accounts. Tested only on a good connection at this point; not yet announced to anyone.

- **2.1 Relay** `site/worker.js`: a Worker that upgrades `/room/<id>` to a WebSocket and hands it to a Durable Object `Room`, one per room id.
  - On connect the room gives the page a peer id and sends everyone's current presence.
  - A message is a presence patch. The room merges it into that peer's presence (top-level keys, `null` clears a key, as `setPresence({g, snap: null})` expects) and passes the patch to the others.
  - On close it tells the others the peer left. An empty room keeps nothing; nothing is ever written to storage.
  - Limits: 12 connections a room, 4096 bytes a message (the limit the game already respects), 30 messages a second per connection, connections accepted only from the site's own address. A page that breaks a limit is disconnected.
  - *Done 3 Dec 2026 (`site/worker.js`, `site/wrangler.jsonc`; runs under `npx wrangler dev` here, Smart App Control allows it).* As built: a presence that would pass 4,096 bytes is refused with a message and the connection stays, as the artifact host refuses such a write (the game already catches it); a message over 8,192 bytes, or more than 30 a second on average (bursts to 60), closes the connection (1009, 4003); a 13th connection is closed with 4001; another site's page gets 403. The page names its own peer id (`?peer=`), used when well formed and free. "ping" is answered by Cloudflare without waking the room (round trip for `__stats.rtt`).
  - **Hibernation: yes (decided 3 Dec 2026).** The room uses the WebSocket Hibernation API (`ctx.acceptWebSocket`), so a room whose pages are quiet (a lobby, an end screen, a friend reading the menu) costs nothing while it sleeps, instead of being billed for every second a page is connected. The drawback the build notes feared, a woken room that has forgotten everyone's presence, does not arise: each page's whole presence (at most 4,096 bytes) is kept on its own connection with `serializeAttachment` (up to 16,384 bytes, per the Durable Objects pages read on 3 Dec 2026), which survives hibernation, and the room rebuilds its list from `getWebSockets()`. Nothing is written to storage. Only the message-rate count is forgotten on waking, which merely resets it. A relay restart (a deploy) still drops every connection: step 3.7.
- **2.2 Stand-in for the artifact host** `site/room-shim.js`, put in front of the game's script by the build. It defines `window.claude.use('room')` and returns an object with the same `peers()`, `presence()` and `onPeers()`, plus `link` (the invite address) so the game can tell it is on the website.
  - The room id lives in the address: `https://<site>/#K7QD2M`. A page opened with one connects at once. A page without one connects when the player clicks Host, and the id is then put in the address bar.
  - `onPeers` changes are passed on once a frame at most.
  - It measures the round trip to the relay every few seconds for `__stats`.
  - It holds the test settings of TT3, on localhost only.
  - *Done 3 Dec 2026 (`site/room-shim.js`, the build's fourth inline script).* The page names itself before it connects, so `peers()` lists it at once. A room id is six letters and digits without look-alikes (`#K7QD2M`). The TT3 settings sit between `/*TT3*/` markers: `node build.mjs --test` keeps them, the normal build cuts them out, and `build-check.mjs` checks both. Addresses: `?net=delay:20,jitter:0,stall:1/30,kbs:20` (stall = N s of silence every M s; kbs = KB a second each way), on localhost only.
- **2.3 Small changes in `index.html`**, all behind `net.room.link` (absent on the artifact page, so nothing changes there or in Classic's rules):
  - the hosting panels (`renderMp`, `renderMpN`) show "Send this link to your friends" with a Copy button;
  - a page opened from an invite link goes straight to the list of games in that room (`showJoinList`);
  - the note under the buttons reads "Online play: host a game and send your friends the link."
  - *Done 3 Dec 2026, plus one more line behind the same guard: an empty list of games on the site says "No open games in this room yet. Ask your friend to host a game and send you the link." T1.1 passed (6 of 6 battles identical to `classic.html`). The wrapper's Phase 1 note fix is removed.*
- **2.4 Test tools** TT3, TT4 and TT6. *Done 3 Dec 2026: TT3 in the stand-in (above); TT4 in `site/tests/online.mjs` (reads the host's and friends' pages at the same moment, and a recorder in each friend's page measures every drawn frame); TT6 in `site/tests/lib/players.mjs` (the real stand-in run in Node, and plain WebSocket players) with `site/tests/lib/relay.mjs` (starts `wrangler dev`).*
- **2.5 Tests.** The Dec 2026 mock (`_mp-test.html` in `CLAUDE.md`, rebuilt under `site/tests/`) must pass unchanged: Classic duel, and eight players 4 v 4 with a rematch. Then T2 in full, T1.4 and T1.5, and T4 on the good connection only. *Done 3 Dec 2026 (numbers in `site/tests/RESULTS.md`). The Dec 2026 mock's scenarios (Classic duel; eight people 4 v 4 with a rematch; also 2 v 2) were rebuilt as `site/tests/online.mjs`, which runs them over the real relay and stand-in with friends joining by invite link, rather than over an in-memory store; `lib/room.mjs` stays the in-memory room for the Node tests T1.4 and T1.5, and T2.1 checks the relay call by call against it. All pass, with no script errors. T2: 2.1, 2.2, 2.3, 2.4, 2.7 pass; 2.5 fails (for 3.5) and 2.6 fails (for 3.7), as expected. T1.4 and T1.5 pass. T4 on the good connection: T4.1, T4.2, T4.3, T4.6, T4.7 pass; T4.4 fails (the friend's unit turns after 360-394 ms against 240; for 3.4/3.5).*

## Phase 3: online play, smooth

Result: every test in this brief passes. Each step starts by running the test that measures its weak point, so the fix is judged against numbers, and a weak point that already meets its target is left alone.

All changes are in the online paths (`mode` 'host' or 'guest') or behind `net.room.link`, so solo Classic keeps matching `classic.html` (T1.1 after every step). The host and friend fixes also reach the artifact page, which shares the file; the network messages do not change, so an old artifact page and a new one can still play each other.

- **3.1 The host keeps running when hidden (W1; T5.1).** While the host's tab is hidden, a timer in a Web Worker (which browsers do not slow down) drives `update` and `sendSnap` at 30 steps a second, and drawing is skipped. *Done 3 Dec 2026, changed: browsers also stop the frames of a minimised or covered window without saying the page is hidden (Edge did so in T5.1), so during every host battle the worker ticks and steps the battle whenever no frame has come for 0.1 s. The content policy allows `worker-src blob:`; where a worker is refused nothing changes. T5.1 in Edge: the friend's battle at 100.6% of true speed with the host's tab covered, 99.6% with its window minimised (was 26%).*
- **3.2 The host keeps true speed when slow (W2; T3.2).** In host mode, a frame longer than 0.05 s is made up with extra `update` steps, up to 4 a frame, with drawing switched to dots first. *Done 3 Dec 2026: up to 5 steps a frame covering at most 0.25 s; soldiers turn to dots after 1.5 s of host frames over 50 ms. T3.2 (host's processor slowed 6 times, 16-17 frames a second): the friend's battle at 99.7-100.2% of true speed. At 20 times (2-3 frames a second) the host keeps only 30-65% and its page is too busy to read its line, so it drops; reported, not a target.*
- **3.3 Frame-rate independence (W6; T1.2, T6.3).** Only if T1.2 fails: online battles run on a fixed step of 1/30 s with the drawing in between. Solo Classic keeps today's loop. *Not needed (3 Dec 2026): T1.2 passed (540 battles, step sizes 1/20 to 1/144 s change battles no more than chance) and T6.3 agreed (battle at 1.004 / 1.001 / 1.001 of real time at 30, 60 and 144 frames a second).*
- **3.4 Smooth units on a friend's page (W3; T4.1, T4.2).** Keep the last two snapshots of each unit with their battle times and draw the unit between them, about 150 ms behind the newest. When news is late, carry the unit on toward its target (`tx`, `ty`, already in the snapshot) at its own speed for up to half a second, then hold. A unit more than a set distance out is moved at once, not slid across the field. *Done 3 Dec 2026, changed: no fixed delay; each unit is carried on from its last two samples by the host's clock for up to 0.5 s plus half the round trip (0.15 s when engaged), never past its target, with the difference faded out over 0.15 s and a jump beyond 120 map units. The player's own units turn at once to a new order. T1.5 perfect connection: 1.1 / 3.4 / 23.9 map units (median, 1 in 20, worst; was 5.5 / 16.6 / 33.4); T4.4 turn 86-108 ms (was 360-394).*
- **3.5 No backlog on a slow line (W4; T2.5, T4.8).** The relay keeps only the newest snapshot waiting for each friend. The host skips a snapshot when its own line is backed up (`bufferedAmount`). *Done 3 Dec 2026, changed: the relay does not drop snapshots (presence is whole, not a stream) but holds back what a page has not read: past 32 KB unread it stops sending to that page and, once the page catches up, sends each held sender's whole presence. Pages acknowledge every 8 KB read. Host timer fixed: 10 parts a second (T1.4). T2.5: the slow friend's newest snapshot 1.2 s old at first, 1.6 s after 40 s (was growing to 13.5 s). T4.8 (friends on 1 Mbit/s, 5 minutes): news 96 ms behind on average at the start, 92 at the end, steady.*
- **3.6 Connection sign.** A small dot by the clock on a friend's page: green, yellow or red by snapshot age, with "Connection is slow" after 3 s of red. Online only. *Done 3 Dec 2026: green under 400 ms, yellow under 1.2 s, red beyond. On the bad line it showed red in 4.9% of frames.*
- **3.7 Short drop-outs and restarts (T2.6, T5.3 to T5.5, T5.10).** The shim reconnects for 10 seconds with the same peer id (a token kept in `sessionStorage`) and sends its whole presence again, since a restarted relay has forgotten it. The room keeps a silent peer's presence for 10 seconds before announcing that it left. *Done 3 Dec 2026, changed: the peer id and a secret key are kept in memory, not `sessionStorage` (a reload is a new player, as on the artifact page). The relay keeps a dropped or 15-s-silent page's place 10 s; the same id and key take it back, or take over a connection the relay still thinks open. A friend's army goes to the computer only after that. T2.6, T2.8, T5.3, T5.4, T5.5, T5.10 pass.*
- **3.8 Leaving, errors and versions (W5; T5.6 to T5.9).** The browser asks before an online battle's page is closed. A host of a newer version tells an older page to reload (the build's version number, carried in the host's `g`). *Done 3 Dec 2026: the warning only during online battles on the site; the host's `g` carries `bv`, and a page of another version gets Reload instead of Join. Also: busy games say "under way or full", friends see "A friend has left: the computer takes over the X army", and a friend taken over while away is told so. T5.6 to T5.9 pass.*
- **3.9 Daily limit (T5.11).** The relay answers with a clear refusal, and the menu says "Online play is full for today. It is back after midnight UTC." *Done 3 Dec 2026: the Worker answers a refused room with a WebSocket closed with 4002 (`PRETEND_FULL=1` imitates it locally). T2.9 and T5.11 pass. Whether Cloudflare's real refusal reads as the Worker expects can only be seen once deployed.*
- **3.10 Full test run:** `npm test`, `test:e2e` and `test:soak`, all green, results written down. Then deploy after the owner's go-ahead, and T8 in full. Only after T8.2 is the link given to other people. *Run 3 Dec 2026 (game at 7e0e9e2): everything passes except Firefox (blocked on this computer); T3.6 (159 KB) and the soak's processor use (26%) failed and were fixed the same day: 128 KB with trimmed fonts, 8% with the field drawn 15 times a second behind the end screen; numbers in `site/tests/RESULTS.md`. Deploy and T8 wait for the owner (Stop C).*
- **3.11 Notes.** Add a "Website" section to `CLAUDE.md`: address, how to build, test and deploy, what the relay does, the measured numbers, and that both the site and the artifact come from `gaugamela-poc/index.html`.

## Later, only if wanted

- A custom domain (owner buys it; pointing it at the Worker takes a few minutes).
- A list of open games anyone can join, for players without friends at hand. **Built 16 Dec 2026 (issue 29, the owner's yes to the design note on the issue)**: the `Directory` Durable Object (one for the site), fed by each room for its own public lobby, `GET /lobbies`, a "Public game" switch in the host's lobby of the new modes (off by default), "Find a game" on the menu, Remove for a joined place, a name filter, 2 public lobbies per address, 30 entries, 3-minute expiry, a daily cap of 20,000 requests to the list. Not live until the owner deploys; the design note recommends that only after the play tests (#11) and the name check (#13). See CLAUDE.md, Website, "Public games".
- Touch controls for tablets. A larger piece of work: selecting, dragging lines and the order bar all assume a mouse.
- Visitor counts without cookies. *Built 16 Dec 2026 (issue 30, the sprint's choice after the owner's "take initiative"): counted in the Worker, not with Cloudflare Web Analytics: no analytics script, no cookie, the content policy as it was. The page stays a static file (it never runs the Worker, so it loads even when the free plan's daily Worker requests are used up); the site's own wrapper script sends one bodyless `POST /v` per page load, failures ignored. Three totals a UTC day (page views, rooms opened, friends joined) in one Durable Object `Counts`; nothing about a person; `GET /stats` gives them as JSON; `/v` and `/stats` use Worker requests from the daily allowance; the About dialog says so. Not deployed: waits for the owner's yes. See `CLAUDE.md`, "Website".*
- Install as an app and play offline (solo only). **Built 16 Dec 2026 (issue 117)**: a manifest with the crown emblem's icons, a network-first service worker keeping the page and fonts, the online buttons off with a note while offline. Not live until the owner deploys. See CLAUDE.md, Website, "Install as an app".

## What the tests cannot show

- Real distance. The bad-connection settings imitate delay and stalls, but a relay on another continent, a crowded home Wi-Fi or a mobile network can behave in ways they do not. Only T8.2 and T8.3 cover this, and only for the connections the owner's friends happen to have.
- Real Safari and real Macs, unless someone in T8 has one.
- Many rooms at once on the live service. T2.3 runs ten rooms locally; the free plan's limits make a large live test pointless.
- How it feels. The numbers stand in for "smooth"; T8.2 asks two people.

## Cost

Free on the free plan with a `workers.dev` address. A domain is about 10-15 € a year. The paid plan (5 USD a month) is only needed if online play regularly hits the daily limit.
