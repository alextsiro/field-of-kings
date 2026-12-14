# Improvements: build brief (after the multiplayer build)

This brief is for a session that improves `gaugamela-poc/index.html` once all six phases of `MULTIPLAYER-PLAN.md` are built. **Read `CLAUDE.md` first.** Its ground rules all apply:
- The game stays one self-contained file.
- Use only art made for this game, never the original game's assets.
- Never edit `classic.html`.
- Classic must keep matching `classic.html`: guard every new behaviour with `KIND !== 'classic'` or a rules flag that is off in Classic, or keep it purely visual or on the menu, where it can't change the simulation.
- Ask the owner before publishing to the shared page.

The list comes from a review on 2 Dec 2026. I played through the menu, muster, deploy and a team battle, and ran computer-only battles in every new mode: 2 v 2, 4 v 4 with fog of war and limited arrows, 6-army all against all with objectives, and Friends vs computer against General. No script errors, and every battle finished.

**The owner first excluded sound, then asked for it on 3 Dec 2026.** It is built (`CLAUDE.md`, "Sound"); nothing in this brief adds sound.

## Status (checked against the code 13 Dec 2026): Parts A and B built, Part C and D partly built, the rest open

Each open item names its issue at https://github.com/alextsiro/field-of-kings/issues (see `docs/ROADMAP.md`).

- [x] A1 (done 2 Dec 2026) allies on the deploy screen. Allied computer armies stand faintly in their zone; a friend's army shows only as its zone; enemy zones show as red outlines. The view takes in the allies when that costs little zoom.
- [x] A2 (done 2 Dec 2026) narrow windows:
  - the top bar shrinks and truncates names;
  - the key list folds into a "Keys ?" button below 1000 px;
  - the unit panel rises above the order bar below 1200 px;
  - order labels stay on one line;
  - banners wrap.
  
  Measured with no overlaps at 800 × 1100, 1024 × 768 and 1366 × 768, in Classic, 4 v 4 and 8-army all against all.
- [x] A3 (done 2 Dec 2026) menu choices saved in `localStorage`, validated on load. Blocked storage or bad data gives today's defaults.
- [x] A4 (done 2 Dec 2026) "1 point left" and the other count texts.
- [x] B1 (done 2 Dec 2026) minimap: respects fog of war (44 hidden enemies, none drawn), turns with the view, and click or drag moves the camera. `M` hides it.
- [x] B2 (done 2 Dec 2026) groups: Shift or Ctrl + 1-9 sets a group (Ctrl alone is often taken by the browser for tabs). Speed moved to `+`/`-`. Double-click selects every unit of that type on screen.
- [x] B3 (done 2 Dec 2026) concede, solo and online (Classic duel and new modes), plus the box once your army is out. The host can only watch, because its page runs the battle.
- [x] B4 (done 2 Dec 2026) battle report: table plus strength chart. Identical on host and friend pages after a 98-second online 2 v 2.
- [x] B5 (done 2 Dec 2026) lesson, "First battle: a short lesson" on the main menu.
- [x] C1 3 v 3 balance: done 2 Dec 2026. Every nation wins 44-56% in 3 v 3 (840 battles), with `NK[6]` and `PRESET_N` (`CLAUDE.md`, Balance).
- [ ] C2 balance cases not measured with the final values (three armies, uneven teams, Friends vs computer): open, #24.
- [ ] C3 room size with real people: open, #12.
- [ ] C4 units per player in 7-8 army battles: open, #15. A turned view for all-against-all players at the sides: open, #27.
- [x] D1 player names: done 4 Dec 2026, with two differences from the brief: names are up to 16 characters (`cleanNick`), and the deploy screen's ally zones still say "friend" or "computer", not the name. Shown in the lobby's "Who" column, quick-message toasts, `#ffaList`, the battle report, Classic's HUD and every player's commander name plate (`armyNick`, `armyWho`). Checked by `online.mjs` in the duel and team games, not by an eight-player mock game.
- [x] D2 coming back after a drop: built 13 Dec 2026, #17
- [x] D3 say what happens when the host leaves: built 13 Dec 2026 (#35). `hostNote()` puts "The host's page runs the battle: if the host leaves, it ends for everyone." in the host's and the friends' lobby (`renderMpN`) and in the Classic duel's waiting panel (`renderMp`, menu text only); `online.mjs` team4 checks it on all four pages and that it fits at 1366 x 768 and 820 x 600.
- [x] D4 pause online: built 13 Dec 2026, #16
- [x] D5 no sitting back: built 14 Dec 2026, #20 (the clock rule; the flood stays an optional extra, off by default). Objectives default to on in the new modes (`pref.objN`), the clock ends every battle of the new modes, and in all against all an army that routed or killed no enemy man cannot win on the clock.
- [ ] D6 varied computer armies: built 14 Dec 2026, #21; the computer never uses the flank march (owner's choice, 14 Dec 2026), but the 2 v 2 balance still moves by up to 26 points against the same battles without it (India 27% against 53%; site/tests/RESULTS.md); open.
- [x] D7 computer allies that answer pings: built 14 Dec 2026, #22.
- [x] D8 all against all, the computer turns on the leader: built 14 Dec 2026, #23.
- [x] D9 touch controls: built 14 Dec 2026, #26 (Chromium tablet emulation; WebKit not yet run; the tablet size rule on the site is a proposal for the owner).
- [x] D10 watching without playing: built 13 Dec 2026, #18.

Classic still matches `classic.html` (6 of 6 seeded battles). The online mock test passed: largest presence write 2,496 bytes, no rejects.

Line numbers below are from 2 Dec 2026 and will drift. Search for the names instead.

## Part A: quick fixes (do these first, one session)

### A1. Show allies while deploying (team modes)
- **Problem.** In Team battle and Friends vs computer, the deploy screen shows only your own zone and units. You can't see where your ally stands, so you can't plan around it.
- **Where.**
  - `openDeploy` (about line 3215). It has `setup.armies` and `setup.side`.
  - The deploy-zone drawing in `render` (the "Your deployment zone" label, about line 2445). It handles rect and circle zones.
- **What.**
  - Draw each allied army's zone faintly, in its army colour (`armyPal`), labelled with its commander's name.
  - In solo, the computer allies' layout is known (`defaultSpec(A)` through `layoutArmy`), so also draw their units faintly.
  - Online, a friend's positions are secret until they press ready, so show only their zone there.
  - Optionally, show enemy zones as outlines only (they are known anyway).
  - Don't draw this in Classic.
- **Done when.**
  - In a 2 v 2 solo game you see the computer ally's army beside yours while deploying.
  - Online, only friends' zones show.
  - Classic's deploy screen is unchanged.

### A2. HUD and buttons on narrow windows
- **Problem.** At about 800 px wide:
  - the enemy team's bar and name in the top HUD run off the right edge;
  - the King's ability button (`#abBtn`, "Follow me") sits on top of the help text (`#help`, bottom right).
  
  At 1366 × 768 both look fine.
- **Where.** The CSS at the top of the file (`#hud`, `.army`, `#macBar`/`#perBar`, `#help`, `#orders`, `#abBtn`) and `updateHud` (about line 2505).
- **What.**
  - Let the bars shrink, e.g. `min-width: 0` and flexible widths, so names truncate with an ellipsis.
  - Below about 900 px, hide or collapse `#help` (for example to a "?" toggle), or move the ability button so they never overlap.
  - Check the all-against-all list `#ffaList` too.
- **Done when.** At 800 × 1100, 1024 × 768 and 1366 × 768 nothing overlaps or runs off screen, in Classic and in a 4 v 4.

### A3. Remember the menu choices
- **Problem.** Every visit resets mode, nation, opponent, battlefield, computer level, objectives and clock, extras and handicap. `localStorage` isn't used anywhere.
- **Where.**
  - `pref` (the rules choices, near `rules`) and `prefFaction`/`prefFoe` (about line 2843).
  - `prefMap` (about line 2926), `level`, `KIND`, and the startup code that calls `setKind`.
- **What.**
  - Save these to `localStorage` under one key (e.g. `gaugamela.prefs`) whenever they change. Restore them at startup before the menu is first drawn.
  - Wrap reads and writes in `try`/`catch`: the artifact host may block storage, and then the game must behave exactly as now.
  - Validate restored values against `FACTIONS`, `MAPS`, `LEVELS`, `KINDS`, `CLOCKS` and `HANDICAPS`, and fall back to the defaults.
  - Don't store the lineup's other places.
- **Done when.** Choose Romans, Hill country, General, objectives at 16 min, then reload: the menu shows them. With storage throwing errors, the menu shows today's defaults.

### A4. "1 points left"
- **Where.** `pointsText` in `renderSetup` (about line 3170).
- **What.** Use singular and plural ("1 point left", "2 points left"). Check other count texts on the muster, lobby and end screens for the same mistake.

## Part B: bigger improvements (roughly in order of value)

### B1. Minimap
- **Why.** On the large field (4800 × 3000, five to eight armies) you can't follow the battle without zooming out.
- **What.**
  - Draw a small canvas overlay in a corner, for example 200 px wide with the field's aspect ratio.
  - Show terrain (or just the field outline, rivers and hills), every visible unit as a dot in its army colour, objectives when on, and the camera's view rectangle.
  - Click or drag on it to move the camera.
  - It must respect fog of war (`seen(r)`).
  - On guest pages it must turn with the view, the way replicas do when the army faces down the map.
  - Show it in the new modes. In Classic, it can be an option or always on, since it's visual only.
- **Done when.**
  - In an 8-army all-against-all battle the minimap shows all armies, and clicking it moves the view.
  - With fog on, hidden enemies don't appear.

### B2. Better unit control
- **Control groups.** Ctrl+1…9 sets a group from the selection; 1…9 selects it, and pressing it twice centres the camera on it.
  - Today 1-3 set the game speed in solo (`keydown` handler, about line 2633). Move speed to `+`/`-` or to Shift+1-3, and update `#help` and the help card.
  - Groups hold unit references. Drop dead and routed units when a group is recalled.
- **Double-click a unit** to select all your units of the same type (`r.type` or `r.t`) on screen.
- **Done when.** Groups work in solo and online (orders still go through `giveOrder`, and online through `sendOrder`), and the speed keys still work in solo.

### B3. Surrender, and leaving a lost all-against-all battle
- **Problem.**
  - There's no way to give up a lost battle.
  - In all against all, once your army is out ("The … army is out of the battle", about line 1805) you can only sit and watch.
- **What.**
  - Add a "Concede" button with a confirm step. In solo it ends the battle as a defeat.
  - Online, the host treats a conceding army as routed. Pick one of:
    - each conceding unit flees (`r.flee`);
    - or a new guest field, e.g. `cd: round`, that the host applies like `ab`.
    
    Give the host's own concession the same effect, and test it with the mock-room page from `CLAUDE.md` (Testing).
  - When your army is out in all against all, offer "Watch to the end" or "Main menu". Leaving must not break the game for the others: the host keeps simulating, and a leaving guest's army is already handed to the computer.
- **Done when.**
  - Conceding works solo and online.
  - The others' battle goes on.
  - The end screen and match score count a concession as a loss.

### B4. Battle report on the end screen
- **Problem.** `showEnd`/`renderEndN` (about lines 1909 and 1952) give a single line of losses.
- **What.**
  - Add a small table per army: nation, commander, men at start, men lost, units routed, and points when objectives are on.
  - Add a strength-over-time chart: one line per team, or per army in all against all. Sample `teamStrength`/`strength` every 5 s during the battle.
  - Online guests need the samples too. Build them on each page from the snapshots rather than adding them to presence (presence is close to its 4 KiB limit; see `CLAUDE.md`).
- **Done when.** After solo and online battles the report shows the same numbers on every page.

### B5. Tutorial battle
- **Why.** The owner's friend and other new players get no guided start. The help is a key list.
- **What.** A "First battle" button on the main menu. It opens a small scripted Classic-rules fight against a weak computer army, with step-by-step prompts:
  1. select a unit;
  2. move it;
  3. right-drag a line;
  4. charge with cavalry (`C`);
  5. hold ground (`G`);
  6. use the King's ability (`Q`).
  
  Each step waits until the player has done it.
  - It must not change Classic's rules for normal battles: use its own setup and flag.
  - Use only this game's own art and words.
- **Done when.** A new player can finish it in about 3 minutes, and normal Classic battles still match `classic.html` (the seeded equivalence check in `CLAUDE.md`).

## Part C: open from the multiplayer build (needs the owner or the balance tools)

- **3 v 3 balance: done 2 Dec 2026.**
  - Rome scales at five or six armies from its own pick, `PRESET_N` (3-1-1-3-1), the Vikings the same way (3-3-1-1-1), the Persians from 1-1-3-2-2 with `NK[6]` 1.13; Sparta `NK[6]` 0.91 (2-2-2-1-1), Qin 1.12 (3-2-1-1-2).
  - Final round robin (840 battles, 210 per nation): Persia 56%, Rome 53, Vikings 53, Athens 50, India 50, Qin 49, Macedon 46, Sparta 44 (was 29-63%; `CLAUDE.md`, Balance).
  - Still open, #24: three armies, uneven teams and Friends vs computer were not measured with the final `NK`. The Node batch tools (`CLAUDE.md`, Testing) are to be put into the repository by #19.
- **Room size with real people (open, #12).** No one has checked how many signed-in people the shared page's room allows at once. This needs the owner and friends on the published page. If the limit is under eight, cap the lobby at that number.
- **Units per player in 7-8 army battles** (about six plus a hero; open, #15) and a turned view for all-against-all players at the sides (open, #27): ask the owner after they have played.

## Part D: what is still missing for many players (second review, 2 Dec 2026)

Found by reading the combat, computer, objectives, lobby, online and end-screen code after Parts A and B. The drawing code and the muster screen were not re-read. Build in the order given under "Suggested order" at the end of this part. Everything here is for the new modes or is visual, so Classic must still match `classic.html`.

### D1. Player names
- **Status.** Done 4 Dec 2026 (16 characters; the deploy screen's ally zones still show no names). See the status list above.
- **Problem.** `renderLobby` shows only "You", "Host" and "Friend". Quick messages and the all-against-all list name armies ("Roman 2"), not people. With eight players nobody knows who is who.
- **What.**
  - A name box on the main menu, at most 12 characters, saved with the other menu choices (`savePrefs`/`loadPrefs`). The player types it; never take it from the account. Empty means "Friend" or "Host" as today.
  - Friends send it in their `g` (`guestNG`), the host keeps it with the place and publishes it with the places (`hostNG`, `packSlots`/`cleanSlots`). Clean it on every page (length, `esc` when shown).
  - Show it in the lobby's "Who" column, on toasts from pings, in `#ffaList`, on the deploy screen's ally zones and in the battle report.
  - Check the host's largest presence write again with eight 12-character names (mock-room test in `CLAUDE.md`).
- **Done when.** In an eight-player mock game every page shows the same eight names in the lobby, in messages and in the report.

### D2. Coming back after a drop
- **Status.** Built 13 Dec 2026 (#17), new modes only: a dropped or reloaded friend's place is listed as "Take back an army" while the battle runs; the host re-sends `start` beside the snapshots (which keep running, so nobody else waits) until the returning page has built the battle; the first claim wins. Tests: `online.mjs takeback`, `trouble.mjs reload`.
- **Problem.** In `onPeersN`, a friend who disappears after the lobby is replaced by the computer for good. A refresh or a short connection loss ends their game.
- **What.**
  - While a battle runs, a place that was a friend's and is now the computer's shows in the join list as "Take back an army" (the host keeps `open` true for it and marks the place).
  - A friend who takes it needs the battle's start data. The host publishes `start` again for a moment (it already holds snapshots back while `net.startPending`), the newcomer builds the battle from the specs and acknowledges, and snapshots resume. Pages already in the battle must ignore a `start` whose round they have.
  - The newcomer's replica then catches up from snapshots (men lost, routed and dead units, units still waiting off the field).
  - The host sets the army's `owner` back to 'peer' and tells everyone with a banner.
- **Done when.** In the mock room a friend leaves mid-battle, the computer plays their army, the friend joins again, gets the same battle state as the others within a few seconds and can give orders.

### D3. Say what happens when the host leaves
- **Status.** Built 13 Dec 2026 (#35): `hostNote()` in both lobbies of the new modes and in the Classic duel's waiting panel.
- **Problem.** `hostGoneN` ends the battle for everyone, because the host's page runs it. Nothing warns of this.
- **What.** A note in the host's lobby and in the friends' lobby ("The host's page runs the battle: if the host leaves, it ends for everyone"). Moving the battle to another page is not planned.

### D4. Pause online
- **Status.** Open, #16.
- **Problem.** Space pauses only solo games.
- **What.**
  - Any player can ask for a pause (Space, or a button near Concede). A friend sends the request in its own presence; the host stops the simulation and puts a pause flag and the asker's place in every snapshot part, so each page shows "Paused by <name>" and stops its replica.
  - Anyone can end the pause. It ends by itself after 60 seconds. Each player gets two pauses per battle.
  - The battle clock and the report samples stand still while paused.
- **Done when.** In the mock room a friend pauses, every page stops and shows who paused, and the battle resumes on a second press or after 60 seconds.
- [x] **Built 13 Dec 2026 (issue 16).** Tested in `site/tests/online.mjs` team4 on the local relay: every page stopped and named the friend within 163-287 ms, resumed by another page with no jumps, a second pause ended by itself after 60.0-60.2 s, a third was refused. Also stand still: the flood, the fog's lifting, ability cooldowns, fighting sounds. Details in `CLAUDE.md` (Online play, Pause online).

### D5. No sitting back when objectives are off
- **Status.** Built 14 Dec 2026 (#20; the owner's choice of 13 Dec: the clock rule, not a default flood). Objectives on by default in the new modes (`pref.objN`, Classic keeps `pref.obj` off); `clockOn()` runs the clock in every battle of the new modes; `clockWinner`/`clockPick` rank by points, then (all against all only) whether the army routed or killed any enemy man (`stats.hit`), then share of men still fighting, then enemy men routed or killed. Tests: 20 seeded all-against-all battles with objectives off end by 8:00 at the latest, an army that gives no orders does not win (`ffa-6-idle-army`), unit checks of the rule.
- **Problem.** The clock only runs with objectives on (`checkEnd`). With them off, two human teams can wait each other out, and in all against all the best plan is to let the others fight.
- **What.**
  - In the new modes make objectives on the default (`pref`), still switchable.
  - With objectives off in the new modes, the clock still ends the battle (same 8/12/16 minutes): the team with the largest share of its men still fighting wins, and in all against all an army's share counts only the men it has left, so an army that avoided every fight does not win by default against one that destroyed an enemy; break ties by enemy men routed or killed (`stats`).
  - Classic keeps today's rule: no clock without objectives.
- **Done when.** A computer-only all-against-all battle with objectives off always ends by the clock at the latest, and an army that never moves does not win it.

### D6. Computer armies that are less predictable
- **Status.** Built 14 Dec 2026, #21: `aiSpec(A, seed)` keeps the Historical pick and draws a formation (not custom) and a stratagem its units allow (unit and flank side too), checked by `validateSpec`; the seed is drawn at the muster on the page that runs the battle (`setup.aiSeed`; the host sends it as `g.ai` while mustering so friends' deploy screens show the same allied ghosts), and the specs reach friends in the start data as before. Tests: `unit-game.mjs` group "computer" (ten solo starts), `online.mjs aispec`, scenarios with computer armies updated, 2 v 2 round-robin of 560 battles (`site/tests/RESULTS.md`): six nations moved by more than 5 points (Vikings +17, Athens +16, India -19), so the balance check is not met yet.
- **Problem.** In the new modes every computer army comes from `defaultSpec`: the Historical pick, a plain battle line, no stratagem.
- **What.**
  - On the host's page (or the solo page), give each computer army a random formation from `FORMATIONS` (not custom) and a random stratagem that fits its units (`STRATAGEMS`, checked by `validateSpec`). Their specs must travel to the friends in the start data like everyone else's; check how computer specs are sent today.
  - Keep the Historical composition: `NK` and `PRESET_N` were tuned on it (`CLAUDE.md`, Balance). Other picks only after measuring them.
  - Re-measure a 2 v 2 round with these on, to see that no nation moves by more than a few points.
- **Done when.** Ten solo starts of the same lineup show different computer deployments, and a computer flank march and stakes both occur.

### D7. Computer allies that answer pings
- **Status.** Built 14 Dec 2026, #22: `allyPing` (on the page that runs the battle) gives the chosen units `r.ping` for 30 s of battle time, `aiThink` hands them to `pingThink`, then they return to the normal plan. Scenario tests `ping-2v2-attack-fog`, `ping-2v2-help`, `ping-2v2-hold`; `online.mjs allyping` (solo and a friend's ping on the host).
- **Problem.** `showPing` only draws pings and messages. Computer armies on your team ignore "Attack here", "Help me" and "Hold". Pings are also switched off outside online games (`sendPing`).
- **What.**
  - Let pings and quick messages work in solo battles of the new modes when you have computer allies.
  - On the page that runs the battle, when a player sends a message, the computer armies of that team react for 30 seconds: "Attack here": the two nearest free units (not the commander, not the camp watchman) go to the point and fight what they find; "Help me": the nearest free cavalry or reserve unit rides to the middle of the sender's army; "Hold": the ally's units within 400 of the ping hold ground.
  - A toast answers ("<army>: on our way"), so the player sees it was heard.
- **Done when.** In a solo 2 v 2 an "Attack here" ping visibly sends two allied units to the point.

### D8. All against all: the computer should not only hit its neighbour
- **Status.** Built 14 Dec 2026, #23: `mainEnemy`/`pickMain` every 10 s of battle time, `aiFoe` for the long-range targets of chariots, archers, cavalry, chargers and infantry; only in all against all. Only a clear choice counts (best at least 1.1 times the second), else the units fight the nearest. Computer only, identical armies, before and after: four armies won 15-31% by start position before and 21-28% after (80 battles), six 14-21% and 13-24% (72); the army leading at half time won 77.5% then 63.7% (four), 69.4% then 59.2% (six); every battle ended. Results in `site/tests/RESULTS.md` (D8 section).
- **Problem.** `aiThink` sends every unit at its nearest enemy, whichever army that is. The computer never turns on the army that is winning.
- **What.** In all against all, each computer army picks a main enemy every 10 seconds: the enemy army with the highest value of (share of men still fighting, or score lead when objectives are on) divided by distance. Its units prefer targets from that army when one is within one and a half times the distance of the nearest enemy; otherwise they fight the nearest as today.
- **Done when.** In computer-only battles with identical armies no start position wins clearly more than the others (the check in `CLAUDE.md`), and the army leading at half time wins less often than before the change.

### D9. Touch controls
- **Status.** Built 14 Dec 2026, #26: pointer events for touch beside the mouse (tap selects, drag draws the box, two fingers pan and pinch to zoom), an Order toggle and a Halt button in `#orders` on touch screens, the minimap by tap and drag, buttons at least 44 px on touch screens (checked at 800 x 1100 and 1024 x 768), mouse play unchanged. The site lets touch-only screens play when the shorter side is at least 700 and the longer at least 1000 (a proposal put to the owner); phones keep the notice. Tested in Chromium's tablet emulation (e2e group `tablet`); WebKit not yet. Pause and speed in solo, and groups, are still keys only.
- **Problem.** The game listens only for mouse and keyboard, so it cannot be played on a tablet or phone.
- **What.**
  - Pointer events beside the mouse handlers: tap selects, drag draws the selection box, two fingers pan and pinch to zoom.
  - An "Order" toggle in `#orders`: while it is on, a tap moves or attacks and a drag forms a line (the right-click and right-drag of the mouse).
  - The order bar's buttons already work by tap. Check sizes at 800 x 1100 and on the mobile preset.
- **Done when.** A solo battle can be played from start to end with touch only in the built-in browser's tablet preset. Mouse play is unchanged.

### D10. Watching without playing
- **Status.** Built 13 Dec 2026, #18: "Watch game ..." in the join list for any game of the new modes in its lobby or in battle; the watcher has no army, no fog and nothing to press, and gets the end screen (the winner named) and the report. The host sends nothing per watcher; a watcher who arrives mid-battle gets the start again with the snapshot parts cut smaller, so the host's largest write does not grow (3,242 bytes with and without watchers in `online.mjs watch`).
- **Problem.** Only people with an army can be in a game. A ninth friend, or one who arrives late, cannot watch.
- **What.** After D2 (it uses the same late start data): the join list offers "Watch" for a game in its lobby or in battle. A watcher has no army, sends no orders, sees every army without fog of war, and gets the end screen and the report. Watchers don't count against the eight places, but the room's own limit still applies (Part C).
- **Done when.** A ninth mock page watches a full eight-player battle and the host's largest presence write does not grow.

### Suggested order

D1, D3 and D5 (small, one session), then D4, then D6 to D8 (the computer, one session with a balance check), then D2 and D10 (online, one session with the mock room), then D9.

## After each part

- Run the Classic equivalence check (`CLAUDE.md`, Testing) if anything near the simulation changed.
- Update `CLAUDE.md` ("How the file is organised" and anything new in "Online play").
- Tick off items here.
- Ask the owner before publishing. The publishing steps and the Manual-mode requirement are in `CLAUDE.md`.
