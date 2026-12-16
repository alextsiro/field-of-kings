# Multiplayer expansion: build brief

This is the instruction for a chat that will build new multiplayer modes into `gaugamela-poc/index.html`. Read `CLAUDE.md` first: its ground rules (one self-contained file, only art made for this game, never the original game's assets, ask before publishing) all apply here.

## Status (Dec 2026): all six phases built

How the build differs from the brief below, which was written for two nations:

- **Eight nations.** Each army picks any of the eight. Budgets are a share of the nation's own budget (`BK`: 1, 0.61, 0.54, 0.41, 0.34 by number of armies) instead of the Macedonian/Persian table, times a per-nation correction `NK` for the new modes, because the Classic balance does not hold when armies are this small (see section 11).
- **Lieutenants and abilities for all eight.** Three lieutenants per nation on its cavalry type; every King has an ability: the four horse-leading Kings a boost (Alexander's *Follow me* as specified), the four who stay back a rally (Darius' *Royal command* as specified).
- **The Classic online duel keeps its own two-player protocol**, so it plays exactly as before; the eight-place lobby (presence `v: 2`) carries the three new modes. The join list shows both kinds of game.
- **All against all starts are on a circle**, not the ellipse of 5.3: on the wide field the left and right starts stood twice as far from the centre and won 8 of 11 identical-army battles. Crossroads' rises follow the circle.
- **Extras are rule options** (`rules.x`), chosen on the menu: abilities and rally (on by default in the new modes, off in Classic so Classic still matches `classic.html`), fog of war, limited arrows. Stratagems are picked on the muster screen in every mode ("None" by default). Pings and quick messages work in every online battle.
- **Computer reserves** in the new modes join the fight after three minutes or when their front line is mostly gone, so battles of many armies don't stall.
- **Solo play in every mode**: the computer can fill every place but yours.

## What the owner wants

- **Up to 8 players in one battle.**
- **The existing game stays available.** Today's solo battle and 1-v-1 online duel remain a menu choice called **Classic**, playing as they do now. An untouched copy of today's file is also kept (section 2).
- Four categories of play on top of Classic:
  1. **Team vs team**: from 2 v 2 up to 4 v 4.
  2. **Players vs bots**: friends together against computer armies.
  3. **All vs all**: 3 to 8 players, every army for itself.
  4. **Objectives**: things to capture and a battle clock, usable in every mode.
- A set of extras the owner liked (section 8). The owner is lukewarm on limited arrows, so that one is last and optional.

Build in the phases of section 9, one phase per session. Each phase must leave the game working.

## 1. Where the game stands today (facts that shape the design)

- Exactly two sides, `'mac'` and `'per'`. The side string means four things at once: which roster and hero, which colour, which player owns the unit, and which way it faces and flees (`mkReg`, `move`, `aiThink`, `layoutArmy`, `ZONES`, `strength`, `checkEnd`, `stats`, `COLORS`). Enemy tests are `o.side !== r.side`.
- The field is a fixed 3200 x 2000 (`WORLD`), with rectangular deployment zones at the top and bottom.
- Online play uses room presence only, 4 KiB per player. The host simulates and publishes a snapshot 10 times a second (`sendSnap`): about 13 numbers per unit, already trimmed to 11 when the JSON passes 3800 characters. Two historical armies (about 37 units) sit right at that limit.
- The guest publishes its latest order per unit in its own presence (`sendOrder`); the host checks and applies them (`applyGuestOrders`). The guest's view is turned 180° (`flipped`, `toWorld`, `toScreen`).
- `applySnap` only touches the units listed in a snapshot, so a snapshot holding part of the units already works.
- The only way to win is to rout or destroy every enemy unit (`checkEnd`). There is no clock and no rematch: the online end screen only goes back to the menu.
- If the guest leaves, the computer takes over its side (`foeLeft`). If the host leaves, the battle ends.

## 2. Keeping the existing game

- **Before any other change,** copy today's `gaugamela-poc/index.html` to `gaugamela-poc/classic.html` and never edit that copy. It is the fallback: it can be opened locally or published again at any time. Record it in `CLAUDE.md`.
- In the new game the main menu's first choice is **Classic**: solo against the computer, or a 2-player duel, Macedonians against Persians, full budgets (1400 / 1200), the three existing battlefields at their present size, objectives off unless the player turns them on, same controls.
- Classic must keep its feel through every phase. The balance checks in `CLAUDE.md` are run on Classic after each phase and must give the same results as `classic.html`.

## 3. Foundation: armies and teams instead of two sides

Do this first, with no change in behaviour. Everything else depends on it.

- Add a battle-wide list `ARMIES`. Each entry: `id` (0-7), `faction` (`'mac'` or `'per'`: roster, hero, unit art), `team` (0-7), `owner` (a peer id, `'ai'`, or `'local'`), `zone` (deployment area), `facing` (angle toward the field centre), `tint` (colour index, 8 distinct colours), `level` (computer level, for `'ai'` owners).
- Every unit gets `r.army` (index) and `r.team`. Keep `r.side` as the faction only.
- Replace every use of the side string that means something else:
  - enemy or friend: compare `team`;
  - mine to select and order: `ARMIES[r.army].owner` is me;
  - facing at deployment, flee direction, the computer's "forward": from the army's `facing` and `zone` (a routing unit runs to the map edge behind its own zone);
  - losses, strength, collapse below 25%: per army, with team totals where the HUD needs them;
  - colours: by `tint`, so several armies of one faction can be told apart. Key the sprite atlas by tint and build sheets only when first needed.
- **Zones** come in two shapes: a rectangle (Classic, team modes) or a circle (all vs all). `validateSpec` clamps custom positions to the army's zone.
- `layoutArmy(side, spec)` works in the army's own frame (`l` to its right, `d` toward the enemy) and converts to world coordinates in its last line. Change that conversion to use the zone centre and the army's facing angle, and take the width limit (`LIM`, `INF_W`) from the zone's width.
- **Field size becomes a variable.** `WORLD` is set per battle: 3200 x 2000 for up to 4 armies, 4800 x 3000 for 5 to 8. On the large field every map feature (hills, river points, fords, hold-points, zones) is the standard one with its coordinates multiplied by 1.5. Check what the larger field costs the painted background canvas and lower its resolution if needed.
- `aiThink` takes its forward direction and its enemies from the army and team. It must work for any number of computer armies.
- The view: your army at the bottom of the screen, as today, for zones in the top or bottom half (0° or 180°). Other all-vs-all players see the map unrotated in the first version.
- `humanSides()` becomes "which armies have a human owner".

**Done when:** Classic solo and duel play exactly as `classic.html` does.

## 4. Lobby and network for up to eight players

- Hosting opens a lobby panel in place of today's code box. It has **8 slots**. The host picks the mode, the battlefield, objectives on or off and the clock length. For each slot the host sets: open, computer (with level), or closed, plus its team and faction where the mode allows a choice. The modes of section 5 are presets of these settings.
- A joining player sees the open games with their mode and free slots, and picks a slot.
- The host can start once every open slot is filled or switched to computer or closed, and at least two teams have an army.
- The lobby state lives in the host's presence (small: mode, map, options, slot list with peer ids). Each guest's presence carries its code, slot, ready flag and army spec, as today.
- **Start:** the host puts all army specs in its presence and waits until every guest has confirmed (`started: 1`) before the first snapshot, as today, so start data and snapshots never share the 4 KiB. If eight specs with custom positions do not fit in one presence write, send them in two.
- **Snapshots in parts:** split the unit list into parts of at most 3600 characters each and send one part every 0.1 s in rotation. Each part carries the shared fields (sequence, time, winner, scores). Check the size in code, not by guessing. With 72 units this gives each unit an update about 3 to 5 times a second; raise the guest's smoothing if movement looks jumpy.
- **Unit cap:** `MAX_UNITS = 72` across all armies, heroes included. Each army may field at most `floor(72 / armies) - 1` units plus its hero. `validateSpec` enforces both this and the budget for the mode.
- **Orders:** the host reads every guest's presence and accepts an order only when the unit belongs to that guest's army. Keep the per-unit sequence check.
- **Leaving:** a guest who leaves is replaced by the computer at Major level and a banner tells everyone. The host leaving ends the battle for all.
- Allies see each other's units and can select only their own.

**Done when:** an eight-iframe test page (see section 10) can host, fill eight slots, start, exchange orders and finish a battle, with no presence write over 4 KiB.

## 5. The modes

### Budgets

Each player's budget depends on how many armies are in the battle, so the total stays under the unit cap. These are starting values; tune them with the balance checks.

| Armies in the battle | Macedonian budget | Persian budget |
| --- | --- | --- |
| 2 (Classic) | 1400 | 1200 |
| 3 | 850 | 730 |
| 4 | 750 | 650 |
| 5-6 | 580 | 500 |
| 7-8 | 480 | 410 |

### Modes at a glance

| Mode | Humans | Armies | Teams and factions |
| --- | --- | --- | --- |
| Classic | 1-2 | 2 | Macedonians vs Persians |
| Team vs team | 2-8 | 4, 6 or 8 | Macedonian team vs Persian team, 2 to 4 armies each; computers may fill slots |
| Players vs bots | 2-4 | 4, 6 or 8 | Humans share one faction; one computer army per human takes the other |
| All vs all | 2-8 | 3-8 | Every army is its own team; each player picks a faction; computers may fill slots |

### 5.1 Team vs team

- Each team's zone is the full-width strip on its side of the field, split evenly between its armies (2, 3 or 4 sections).
- One player on each team leads the King's army (Alexander or Darius, as today). Every other army has a lieutenant as its hero unit, at no cost:
  - Macedonians: **Parmenion**, **Hephaestion**, **Ptolemy** (Thessalian-type cavalry).
  - Persians: **Mazaeus**, **Bessus**, **Ariobarzanes** (Bactrian-type cavalry).
- A lieutenant has the morale aura at half its radius, and losing him costs only his own army 15 morale. Losing the King still shakes the whole team, as today.
- Win and lose as a team. The HUD shows team strength, with your own army marked.
- Uneven teams (for example 3 v 2) are allowed; the smaller team's armies get the budget of the row that makes the team totals equal.

### 5.2 Players vs bots

- Humans deploy as in team vs team.
- The computer fields one army per human with the same budget row, multiplied by a level factor (Captain 0.8, Major 1.0, General 1.2), kept under the unit cap. One computer army has the King, the others a lieutenant.
- The level's damage, morale and thinking-speed handicaps (`LEVELS`) apply to computer armies in this mode too.
- Target: a competent group beats Major most of the time and loses to General about half the time.

### 5.3 All vs all

- **Zones** are circles spaced evenly on an ellipse around the field centre, each army facing the centre. Standard field (3-4 armies): ellipse radii 1280 x 760, zone radius 300. Large field (5-8 armies): ellipse radii 1950 x 1200, zone radius 380.
- New battlefield **Crossroads** for this mode: a low hill in the centre and a ring of evenly spaced rises halfway out, one between each pair of neighbouring zones, so every start is alike. The three existing maps stay Classic and team maps.
- Each army has its own King unit (Alexander for a Macedonian army, Darius for a Persian one) and its own tint.
- An army with no unrouted units is out. Its player keeps watching. The last army standing wins; with objectives on, the score decides at the clock.
- The computer in a slot attacks its nearest enemy, whichever army that is.

## 6. Objectives (a rule set for every mode, Classic included)

- **Hold-points.** Drawn as standards on the ground in the owner's colour. Standard-field positions (multiply by 1.5 on the large field):
  - Plain: `(1600,1000)`, `(760,1000)`, `(2440,1000)`.
  - River: the three fords, at `x = 820, 1600, 2380` on the river line.
  - Hills: the central hill `(1600,1000)` worth double, `(880,1260)`, `(2320,740)`.
  - Crossroads: the central hill worth double, plus every rise in the ring.
- **Taking a point:** a team takes it after 6 seconds with at least one of its unrouted units within 140 of it and no enemy unit within 140. It stays theirs until another team takes it.
- **Score:** each held point gives its team 1 point every 5 seconds.
- **Camps:** one tent camp at the back of each team's zone (each army's zone in all vs all). An enemy unit within 90 of it for 5 seconds, with no defender within 90, sacks it. Once only: 40 points to the sacker and 15 morale off every unit of the camp's owner.
- **Kings:** routing or destroying an enemy King gives 60 points (a lieutenant 25).
- **Clock:** 12 minutes by default (host can pick 8, 12 or 16). A total rout still wins at once. Otherwise the highest score wins when the clock runs out; a tie goes to the team with more men left.
- **HUD:** clock and each team's score at the top, a capture ring filling on a point while it is being taken.
- **Network:** scores and point owners ride in every snapshot part (a few numbers).
- **Computer:** with objectives on, idle computer infantry near an unheld or enemy-held point goes to it, and one unit stays near the camp.
- With objectives off, everything plays as today.

## 7. Rules that keep it fair between humans

- **Rematch:** the end screen offers a rematch to everyone in the lobby (with sides swapped in Classic and team modes). The host's page keeps the lobby open and shows a running match score.
- **Handicap:** the host can give any slot 80%, 90% or 100% of its budget.
- **Countdown:** a 3-second count before the battle starts on every screen.

## 8. Extras the owner liked

Build these after the modes work. Each needs new bits in the snapshot flags (1024 and up are free) and in the order flags.

1. **King abilities,** one per King, 90-second cooldown, a button in the command bar and the key `Q`. Alexander's *Follow me*: for 8 seconds, cavalry of his army within 300 gets +25% charge damage and speed. Darius' *Royal command*: units of his army within 350 regain 25 morale at once. Lieutenants have none.
2. **Rally.** A routing unit that comes within 250 of its own King or lieutenant, with no enemy within 200 of it, stops fleeing once: it comes back at 40 morale and cannot be rallied again.
3. **Secret stratagems.** Each player picks one on the muster screen; it stays hidden until it acts. *Flank march*: one chosen cavalry unit starts off the field and arrives at minute 2 from the side the player chose. *Stakes*: one infantry unit starts behind stakes that cancel the first cavalry or chariot charge against its front. *Forward camp*: the player's zone reaches 150 farther forward. *Veterans*: one unit starts with +20 morale. The spec carries the choice; `validateSpec` checks it.
4. **Fog of war.** Enemy units are drawn only when within 700 of one of your team's units (900 from high ground, 450 if the enemy stands behind a hill from every viewer). The host still sends every position, so this is honour-system fog between friends; say so in the menu note.
5. **Pings and quick messages.** Alt-click puts a ping on the map for your team for 4 seconds; four fixed messages ("Attack here", "Help me", "Hold", "Well fought"). They ride in each player's own presence.
6. **Optional, lowest priority: limited arrows.** 20 volleys per missile unit, shown in the unit panel.

## 9. Phases (one session each)

1. **Backup and foundation** (sections 2 and 3). Make `classic.html`, then the armies-and-teams rework. No visible change.
2. **Objectives and clock** in Classic (section 6), plus rematch, handicap and countdown (section 7).
3. **Lobby and network for eight** (section 4), with only the Classic duel running on top of it at first.
4. **Team vs team and players vs bots** (5.1, 5.2), including the large field.
5. **All vs all** with the Crossroads map (5.3).
6. **Extras** (section 8), in the listed order, as many per session as fit.

After each phase: run the tests below, update the "How the file is organised" and "Online play" parts of `CLAUDE.md`, and ask the owner before publishing to the shared page.

## 10. Testing

- Local file in the built-in browser and fast-forwarded battles, as described in `CLAUDE.md`.
- Online: extend the two-iframe mock-room test page to eight iframes sharing one in-memory presence store that rejects any presence over 4 KiB. Drive a full lobby, start, orders from every guest, a guest leaving mid-battle, and the end screen with rematch. Delete the test page afterwards.
- Log the largest presence write of each player during a full-size battle of every mode.
- Balance: Classic matches `classic.html`; with objectives on, an army that never moves loses on points; the targets of section 5.2 for players vs bots; in all vs all with only computers, no start position wins clearly more often than the others.
- Frame rate: a 72-unit battle on the large field must stay playable on the host's machine, which also runs the simulation; the automatic switch to dots (`dotZoom`) is allowed to kick in. If it is not playable, lower `MAX_UNITS` and the budget table together.

## 11. Open points to confirm with the owner while building

- **Still open after the build** (checked 13 Dec 2026): how many people the published page's room allows at once (8, the game's most players: owner's decision 16 Dec 2026, #12, not measured; tested only with a mock room of eight); whether all-against-all players at the sides want a turned view (owner's yes 16 Dec 2026, built the same day, #27); and the balance of three armies, uneven teams and all against all by nation, measured on 14 Dec 2026 and found off target, not yet tuned (#24; Friends vs computer measured and on target; see `CLAUDE.md`, Balance).
- **Team-battle nation balance: done 2 Dec 2026.** `NK` has one table per army count (about 11,000 computer battles). Every nation wins 43-58% in 2 v 2 and 42-61% in 4 v 4. 3 v 3 was at 29-63% and is now 44-56% (840 battles): Rome, the Vikings and the Persians scale at five or six armies from their own picks (`PRESET_N`), and Sparta and Qin got new `NK[6]` values.
- **How many people the page's online room allows at once has not been checked** (#12: the owner decided on 16 Dec 2026 to take it as 8, the game's most players, so no cap; still to be confirmed by a play test). Before Phase 3, confirm on the published page that eight signed-in people can be in the room together. If the limit is lower, that number becomes the maximum.
- **Units per player in seven- and eight-army battles: decided 15 Dec 2026 (#15; owner's answer 15 Dec 2026, 'do as you wish'; decided on that): `MAX_UNITS` stays 72**, so each player commands about 6 units plus a hero. Reasons: 72 units already need two snapshot parts (largest write 3,458 of 4,096 bytes), and a larger cap would add a third, so friends' pages would refresh each unit less often; `NK[8]`, `PRESET_N[8]`, `NKF[7]` and `NKF[8]` were all tuned at 72 and would need measuring again; the only measured gain is 4 v 4 balance, where two nations are still outside the target (Macedon 63.7%, Rome 41.1%). The dependency on play tests with real people (#11) was waived by this answer.
- Only players at the top or bottom saw the map turned toward them in the first version of all vs all. **Built 16 Dec 2026 (#27, owner's yes the same day): in all against all every player's view turns freely about the field's centre by the army's `facing`** (`viewRot`, `w2v`/`v2w`, `viewBox`), so from every start the army begins at the bottom of the screen facing up; field, fog, flood, pings, drag lines, name plates and the minimap (`miniQ`/`miniOf`: the turned field shrunk to fit) follow, text stays upright, and every input maps back. Classic, team battles, Friends vs computer and watchers keep the plain or half-turned view.
- All budget, score and timing numbers here are starting values.
