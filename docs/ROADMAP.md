# Field of Kings: roadmap

Written 13 Dec 2026. The work still open after the multiplayer build, the improvements review and the website, sorted into five milestones. Each line is an issue at https://github.com/alextsiro/field-of-kings/issues; the issue holds the requirements, the acceptance criteria and the tests.

Every issue links to the three guides in `docs/agents/`: [GUIDELINES.md](agents/GUIDELINES.md), [INSTRUCTIONS.md](agents/INSTRUCTIONS.md), [TESTING.md](agents/TESTING.md). New issues use the template in `.github/ISSUE_TEMPLATE/agent-task.md`.

## Where the project stands

Built: the game with eight nations and four modes for up to eight players, the website with its relay (seven deploys), sound, fog of war, the flood, Party mode, players' names. Not yet done: automatic checks, play tests with real people, and most of Parts C and D of the improvements plan.

Of the improvements plan (checked against the code 13 Dec 2026): Parts A and B are built (2 Dec 2026); in Part C the 3 v 3 balance is done (2 Dec 2026, every nation 44-56%), units per player is decided (15 Dec 2026, #15: `MAX_UNITS` stays 72), room size is decided (16 Dec 2026, #12: 8, owner's decision), the rest is #24 and #27 (#27 built 16 Dec 2026); in Part D, D1 player names is done (4 Dec 2026, 16 characters; the deploy screen's ally zones still show no names), D5 is built (the flood 4 Dec 2026, the clock rule 14 Dec 2026, #20), and D2, D4, D6 to D10 are #17, #16, #21, #22, #23, #26 and #18 (D7, #22, built 14 Dec 2026; D8, #23, built 14 Dec 2026; D9, #26, built 14 Dec 2026). D3 (a lobby note that the battle ends for everyone if the host leaves) is built (13 Dec 2026, #35).

## Order

M1 comes first: it gives every later change a safety net. M2 runs beside it, because it mostly waits for the owner and friends. M3 and M4 can run in either order or side by side (M3 is online play, M4 the computer and balance). M5 is "only if wanted".

```
M1 tests and coverage ──┬──> M3 online play that forgives ──┐
                        └──> M4 smarter computer, balance ──┼──> M5 wider reach
M2 ready for real players (owner) ──────────────────────────┘
```

## M1 Test foundation and 70% coverage

Goal: automatic checks on every change, and line coverage of at least 70% overall and for each part (game, relay, stand-in, build), enforced on pull requests. Coverage baseline (#3, 13 Dec 2026, `npm run coverage -- --quick`): 78-79% overall; game script 80%, relay 0%, stand-in 96%, build 97%. After #9 (14 Dec 2026): 90.4% overall; game 89.5%, relay 100%, stand-in 100%, build 97.4%, enforced by the gate in `npm run coverage`.

| # | Issue | Size | Needs |
|---|---|---|---|
| 1 | Run the standing checks automatically on every push and pull request (done 13 Dec 2026) | S | |
| 2 | Make the browser test suites run on Linux and in CI (first Firefox run) (done 13 Dec 2026) | M | 1 |
| 3 | Build the coverage report and measure the baseline (done 13 Dec 2026) | M | |
| 4 | Unit tests for the game's pure helpers (done 13 Dec 2026) | M | 3 |
| 5 | Seeded battle scenarios for every mode and every extra (done 13 Dec 2026) | M | 3 |
| 6 | Browser tests for the menu, muster, deploy, orders and end screen (done 14 Dec 2026, Chromium) | M | 2, 3 |
| 7 | Unit tests for the relay and the stand-in (done 13 Dec 2026: relay and stand-in 100% line coverage) | M | 3 |
| 8 | Tests for the site build (done 13 Dec 2026) | S | 3 |
| 9 | Reach 70% coverage and enforce it on every pull request (done 14 Dec 2026: overall 90.4%, game 89.5%, relay 100%, stand-in 100%, build 97.4%; `npm run coverage` fails under 70% or one point below `site/tests/coverage-floor.json`; the workflow is ready but Actions is off) | M | 3 to 8 |
| 10 | Bring the plans up to date with what is built (done 13 Dec 2026) | S | |
| 83 | e2e `tablet` group: order bar check flaky at 1024 x 768 (done 14 Dec 2026: the test waited for the bar, already shown with only the King's button; it now waits for the unit orders) | S | 26 |

Start with 1, 3 and 10 (no dependencies). Then 2, 4, 5, 7, 8 can run side by side. 9 closes the milestone.

## M2 Ready for real players

Goal: everything that must be true before the link is given out widely. Each needs the owner.

| # | Issue | Size | Needs |
|---|---|---|---|
| 11 | Play tests with real people on the live site (T8.2 to T8.4) | M | |
| 13 | Check the name "Field of Kings" (O10) | S | |
| 14 | Bring the shared artifact page up to date | S | |
| 12 | Find out how many people the shared page's room allows: decided 16 Dec 2026 (owner: 8, the game's most players; no lobby cap; not measured; dependency on #14 waived) | S | 14 |
| 15 | Decide the number of units per player in seven- and eight-army battles: decided 15 Dec 2026 (owner's answer 15 Dec 2026, 'do as you wish'; decided on that: `MAX_UNITS` stays 72; dependency on #11 waived) | S | 11 |

## M3 Online play that forgives

Goal: a dropped connection, a needed break or a late friend no longer spoils a game (improvements plan, Part D).

| # | Issue | Size | Needs |
|---|---|---|---|
| 16 | Pause in online battles (D4): built 13 Dec 2026 | M | |
| 17 | Take back your army after a drop or a refresh (D2): built 13 Dec 2026 | L | |
| 48 | Take back an army without a reload, and tell a page whose claim lapsed: built 14 Dec 2026 | S | 17 |
| 18 | Watch a battle without playing (D10): built 13 Dec 2026 | M | |

## M4 A smarter computer and fair nations

Goal: computer armies that surprise and cooperate, battles that always end, and the balance cases still unmeasured.

| # | Issue | Size | Needs |
|---|---|---|---|
| 19 | Put the balance tools into the repository: built 14 Dec 2026 | M | |
| 20 | No sitting back when objectives are off (D5): clock rule built 14 Dec 2026 | M | |
| 21 | Computer armies with varied formations and stratagems (D6) | M | 5, 19 |
| 22 | Computer allies that answer pings (D7): built 14 Dec 2026 | M | |
| 23 | All against all: the computer turns on the leader (D8): built 14 Dec 2026 | M | |
| 24 | Measure the balance cases never measured with the final values: measured 14 Dec 2026 (#86); 4 v 4 tuning through `NK[8]` tried 15 Dec 2026, not reached (unit steps too coarse), and through `PRESET_N[8]` swaps 15 Dec 2026, not kept (four nations still out; RESULTS.md); Macedon and Athens swaps with that set 15 Dec 2026, kept as `PRESET_N[8]` (672 battles: two nations out, Macedon 63.7% and Rome 41.1%); Macedon down and Rome up 15 Dec 2026, not kept (four and three nations out over 336 battles; RESULTS.md); Macedon with allied hoplites for the second phalanx (1-1-1-0-1-1-1) 15 Dec 2026, not kept (Macedon 36.3%, Sparta 57.1%: still two nations out over 672 battles); a Spartan step down with it 15 Dec 2026, not kept (#104); half-steps (`NKH`: a team's fourth Macedonian army a phalanx less, its fourth Roman army a velites more, in battles of seven or eight armies) 16 Dec 2026, kept: **done**, every nation inside 43-57% on two 672-battle round-robins (seeds 2441/2442: 43.5-54.8%; fresh 2461/2462: 44.6-54.2%; RESULTS.md) | L | 19 |
| 87 | Uneven teams: the smaller team wins too rarely (15.5% at 4 v 3): built 15 Dec 2026 (`UNEVEN` bonus; smaller team 2 v 1 48.5%, 3 v 2 47.3%, 4 v 3 51.5%, 336 battles each; RESULTS.md) | M | 24 |
| 25 | Measure and tune balance with fog of war on: measured 14 Dec 2026 | M | 19 |
| 81 | All against all with fog: six armies grind on past 8:00: fixed 14 Dec 2026 (369 s against 370 without fog) | M | 25 |
| 88 | All against all: its own nation correction (`NKF`), so Persia, Qin and India are not far below chance: built 15 Dec 2026; second step (India's own pick `PRESET_F` at 3 and 4 armies, India 27.1% / 33.8% against chance 33.3 / 25) 15 Dec 2026; third step (`NKF[3]`/`NKF[4]` for Persia, Sparta, Rome, Qin, Macedon) 15 Dec 2026: four armies every nation within 25 +/- 8; target not yet met at 3 armies for Sparta 43.8%, Macedon 42.3%, India 18.5% (see RESULTS.md); fifth step (Macedon picks between with and without Companions, with the India and Sparta picks) 15 Dec 2026: tried, not kept (largest gaps 18.6 / 19.9 / 22.2 against 14.8; among nations with unchanged values Qin and the Vikings swing most); sixth step (that base, Macedon 2-1-1-1-1-1-0, India 3-5-3-2-0, Sparta 2-3-2-1-1-0, on 720 paired battles) 15 Dec 2026: kept, three armies largest gap 14.1 against 16.7, only the Vikings (47.4%) outside 33.3 +/- 8; seventh step (Vikings `NKF[3]` 0.74, four armies Persia 1.57 and Macedon 1.16, paired seeds) 15 Dec 2026: kept, three armies every nation within 33.3 +/- 8 (largest gap 7.0), four armies largest gap 8.3 (Macedon 16.7%) on 120 battles a nation, to confirm on a larger run; eighth step (paired run of 480 four-army battles, 240 a nation, seed 9981) 15 Dec 2026: the seventh step confirmed (Macedon 25.4%, Persia 22.1%), Sparta (33.3%) a step down (`NKF[4]` 0.84, a helot less): every nation within 25 +/- 8 (largest gap 5.0); three armies on a fresh seed (180 a nation): none outside 33.3 +/- 8 (largest gap 7.2); ninth to twelfth steps 15 Dec 2026: six armies within target, eight armies `NKF[8]` of its own (none outside 12.5 +/- 8), seven armies `NKF[7]` (none outside 14.3 +/- 8); thirteenth step 16 Dec 2026: five armies `NKF[5]` (Rome 1, Persia 1.7), none outside 20 +/- 8 on 480 paired battles (largest gap 6.0): **done**, every size from 3 to 8 armies within target on its latest run (five armies to confirm on a larger fresh run) | M | 24 |

Do 24 after 21 and 23 where possible: both change how the computer plays, which moves the numbers.

## M5 Wider reach

Goal: more people can play. All optional; most need the owner's yes.

| # | Issue | Size | Needs |
|---|---|---|---|
| 26 | Touch controls for tablets (D9) (built 14 Dec 2026, Chromium; WebKit run 17 Dec 2026, all checks pass; size rule answered by the owner 14 Dec 2026: touch screens of 700 x 1000 or more play) | L | 6 |
| 27 | All against all: a view turned toward the centre for every player: built 16 Dec 2026 (owner's yes 16 Dec 2026; every player's view turns freely by the army's facing, Chromium tested) | M | owner |
| 28 | Own domain for the site | S | 13 |
| 29 | A list of open games anyone can join (built 16 Dec 2026: `Directory` Durable Object, `GET /lobbies`, Public game switch, Find a game, Remove; not deployed: the owner deploys, after #11 and #13 as the design note recommends) | L | 7, 11 |
| 30 | Visitor counts without cookies, and install as an app: moved to M7 (counts) and #117 (install), 16 Dec 2026 | M | 11 |

## The second roadmap (16 Dec 2026): M6 to M9

M1 to M5 are built except what waits for people or for WebKit. The owner left this roadmap to the sprint ("take initiative", 16 Dec 2026, 19:48 UTC). Order: M6 first (nothing new reaches players until the owner deploys), M7 beside it, then M8; M9 when wanted. Issues #11, #13, #14 moved from M2 to M6, #30 from M5 to M7, #26 and #28 from M5 to M9; #29 (public games) and #68 stay where they were.

```
M6 Go live ──> M7 Watch real play ──> M8 More to play
                                  └──> M9 Reach
```

### M6 Go live

Goal: the current build on the site and the shared page, checked by real people, under a name that has been checked.

| # | Issue | Size | Needs |
|---|---|---|---|
| 13 | Check the name "Field of Kings" (O10): agent's report done 13 Dec 2026, medium risk; the owner decides | S | owner |
| 11 | Play tests with real people on the live site (T8.2 to T8.4): sheet drafted 13 Dec 2026 | M | owner |
| 120 | Deploy the newest build to the website (eighth deploy) | S | owner, 13, 11 |
| 14 | Bring the shared artifact page up to date | S | owner |

### M7 Watch real play

Goal: know how the game is used and where it breaks, without tracking anyone.

| # | Issue | Size | Needs |
|---|---|---|---|
| 30 | Visitor counts in the Worker (no script, no cookie, nothing about a person): decided 16 Dec 2026, built, pull request #122 (not deployed); install as an app split out to #117 | M | |

Faults found in the play tests (#11) become issues here.

### M8 More to play

Goal: new things to do in the game, original to it.

| # | Issue | Size | Needs |
|---|---|---|---|
| 118 | A new battlefield: Woods (forest slows, breaks formations, hides) (done 16 Dec 2026) | L | |
| 119 | Challenges: three solo battles with a goal (done 16 Dec 2026) | M | |
| 126 | Woods: nations outside 40-60% (built 16 Dec 2026, PR: the central wood removed; Athens still 65% in Classic, as on the plain) | S | |

### M9 Reach

Goal: more devices and more ways in.

| # | Issue | Size | Needs |
|---|---|---|---|
| 117 | Install the game as an app and play solo offline: built 16 Dec 2026 (PR, not deployed) | M | |
| 26 | Touch controls for tablets: built; the `tablet` group runs in WebKit too (17 Dec 2026, PR) | L | |
| 28 | Own domain for the site | S | owner, 13 |

## The third roadmap (19 Dec 2026): M10 to M12, some income

The owner asked for a small business case so the project earns some income (19 Dec 2026). It is [BUSINESS-CASE.md](BUSINESS-CASE.md): running costs are near nothing, the number of players is what limits income, and a realistic first year is tens to a few hundred euros, about 1,000 if a games portal takes the game. Playing stays free and fair, and the game's own site gets no advertising. Nothing that costs money, needs an account or shows players something new is built before the owner's answers on #129.

Order: M6 (go live) still comes first, since nothing can be measured or sold before the current build is on the site. Then M10, M11, M12. Three issues can start at once: #130, #131 and #135.

```
M6 Go live ──> M10 Ready to earn ──> M11 First income ──> M12 Something to buy
```

### M10 Ready to earn

Goal: the decisions, the measurements and the pages that must exist before the game asks anyone for money.

| # | Issue | Size | Needs |
|---|---|---|---|
| 129 | Earning: the owner's decisions (name, ways to earn, accounts, tax) | S | owner, 13 |
| 130 | Count battles started and finished, as daily totals (done 19 Dec 2026, not deployed) | M | |
| 131 | A page for strangers and a press kit: built 19 Dec 2026 (`/about`, `site/static/press/`; not deployed) | M | |
| 132 | Terms and a privacy page for the site (the agent drafts, the owner approves) | S | owner, 129 |

### M11 First income

Goal: tips, an itch.io listing and a games-portal version with adverts between battles.

| # | Issue | Size | Needs |
|---|---|---|---|
| 133 | A "Support the game" link on the site | S | owner, 129, 132 |
| 134 | List the game on itch.io (free, pay what you want) | M | owner, 129, 131 |
| 135 | Check the game against a games portal's rules (report, `docs/PORTALS.md`) (done 19 Dec 2026: passes nearly all of CrazyGames' rules; the wrapping needs work; phones are the one rule it cannot meet without changing play; the portals' pages were read through search results only) | S | |
| 136 | A portal version of the game (the portal's kit, adverts between battles) | L | owner, 129, 135 |
| 137 | Submit the portal version and record what it earns | S | owner, 136 |

### M12 Something to buy

Goal: a one-time Supporter pack and the Steam decision, once there are players.

| # | Issue | Size | Needs |
|---|---|---|---|
| 138 | Supporter pack: design note (what is in it, price, keys without accounts) | S | owner |
| 139 | Supporter pack: build it | L | owner, 138, 137 |
| 140 | A Steam edition: report and decision | S | owner, 137, 13 |

## Labels

Type (`type: feature`, `test`, `bug`, `balance`, `docs`, `chore`), area (`area: game`, `ai`, `online`, `relay`, `site`, `ui`, `tests`, `ci`), priority (`high`, `medium`, `low`), size (`S`, `M`, `L`), and state: `agent-ready` (an agent can start once the issues under "Depends on" are closed), `needs-owner` (the owner must act or decide), `blocked`.

## Sprints

A scheduled task runs a sprint every 3 hours: it takes up to six ready issues, builds each with a subagent, has each pull request tested and reviewed by another, merges what passes, and leaves notes as issue comments. The rules are in [agents/SPRINT.md](agents/SPRINT.md); each sprint's summary is a comment on the Sprint log issue (label `sprint-log`).

## Keeping this file true

When an issue closes, tick it here and in its plan. When a new issue is opened, add its line to a milestone. If the order changes, say why.
