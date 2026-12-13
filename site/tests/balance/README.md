# Balance tools

Seeded computer-only battles in Node, many at a time, and the tables that tell whether the nations are fair. These are
the tools of the December 2026 balance work (CLAUDE.md, "Balance targets and results"), rebuilt in the repository on
13 Dec 2026 (issue 19). They only read the game file; nothing here changes a balance value.

Every command runs in `site/` (after `npm ci`, though these scripts need nothing but Node 20 or later).

## How it works

- `make.mjs` writes a **job list**: one battle per line (kind, field, nations and teams, seed, options).
- `run.mjs` plays a job list over worker threads and writes one line of JSON per battle, in job order.
- `sum.mjs` turns result lines into win rates: per nation, per nation and field, per start position.
- `bt.mjs` fits a Bradley-Terry strength to every army composition that actually played.
- `lib.mjs` holds the shared parts, among them `balanceBattle`, the code that runs inside the game.

Every battle loads a fresh copy of `gaugamela-poc/index.html` through `tests/lib/load.mjs` (stand-in page, no browser),
seeds `Math.random` with mulberry32, builds the lineup with the game's own `buildArmies` and `defaultSpec` (the Historical
pick scaled by `presetFor`, with `NK` and `PRESET_N`), makes every army an unhandicapped `'peer'` commanded by the computer,
abilities on (`x` 1), and steps `update(1/30)` until the battle is over (at most 1,200 s of battle time). So the result
depends only on the job and the game file: **the same job list gives the same lines**, with any number of workers.

## Commands

```sh
# 1. a job list
node tests/balance/make.mjs rr --size 2 --seed 2026 --out rr2.jsonl        # 2 v 2 round-robin, 1,120 battles
# 2. play it (3 workers; leave a core free for the rest of the machine)
node tests/balance/run.mjs rr2.jsonl --out rr2-res.jsonl --workers 3
# 3. read it
node tests/balance/sum.mjs rr2-res.jsonl --ref 2v2 --within 3
node tests/balance/bt.mjs rr2-res.jsonl
```

Keep job and result files outside the repository (or delete them); they are not committed.

### `make.mjs`: job lists

| Maker | What it makes | Default count |
|---|---|---|
| `rr --size 2\|3\|4 [--rounds R]` | Same-nation teams, every ordered pair of different nations (so each pair both ways: the first nation in the south), the three team fields in turn | 2 v 2: 20 rounds = 1,120; 3 v 3: 15 = 840; 4 v 4: 12 = 672 (the December counts) |
| `mixed --size N [--count C]` | Random mixed-nation teams: every army's nation and the field drawn at random | 400 |
| `ffa --armies N [--nation F\|all] [--rounds R]` | All against all on Crossroads, N identical armies, one battle for every turn of the start circle in each round, so every army starts once from every place | 5 rounds x N |

Options for every maker: `--seed S` (the list's seeds follow from it), `--nations a,b` (only these nations),
`--vs nation` (rr: only pairs with this nation, to screen one nation against the other seven), `--maps plain,river`,
`--nk '{"4":{"rome":1.02}}'` (NK values for these battles), `--force 'rome=3-1-1-3-1'` (every Roman army fields exactly
these counts, in roster order; the game's `validateSpec` still applies budget and unit cap),
`--preset-n '{"6":{"rome":{"Historical":{...}}}}'` (PRESET_N entries), `--x 3` (extras bits: 1 abilities, 2 fog, 4 limited
arrows), `--obj --clock 12` (objectives), `--max 1200` (longest battle, seconds), `--full` (fill every army to its cap).
NK keys are the share of the budget: `4` for three or four armies, `6` for five or six, `8` for seven or eight.

### `run.mjs`: play a job list

`node tests/balance/run.mjs jobs.jsonl --out results.jsonl [--workers N] [--resume] [--game file]`

- `--workers`: threads (default: the number of cores less one). Use at most the free cores.
- `--resume`: keep the lines already in `--out` and play the rest (after a stop).
- `--game`: another copy of the game file (for example an older commit, to compare before and after a change).
- Each line: the job, plus `w` (winning team; all against all: winning army; `-1` draw, `-2` not over by `max`),
  `t` (battle seconds), `lostBy` and `men0` (men lost and men at the start, per army), `comps` (each army's units in
  roster order, e.g. `2-2-1-2-1`), `h` (hash of every unit's final position). A battle that throws writes `err` and
  makes the command exit 1.

### `sum.mjs`: win rates

`node tests/balance/sum.mjs results.jsonl [more.jsonl ...] [--ref 2v2|3v3|4v4] [--within N]`

Per kind of battle (2 v 2, 3 v 3, all against all of 6, ...): battles, average length, draws; per nation the battles,
wins, draws, rate and a 95% range (Wilson; a draw counts as half a win); nation by field; win rate by start position
(team battles: south and north; all against all: place 0 to N-1, place 0 at the bottom). `--ref` prints the December
figure from CLAUDE.md beside each nation and the difference; with `--within N` it fails when a nation is more than N
points away.

How wide the range is: 280 battles per nation (the 2 v 2 round-robin) gives about +/-6 points; a nation's figure from
two runs with different seeds can differ by several points without anything having changed.

### `bt.mjs`: strength per army composition

`node tests/balance/bt.mjs results.jsonl [more.jsonl ...] [--nation rome] [--min 10] [--size 2]`

Each side of a team battle is one player: its nation and the units its armies really fielded. Pool every run you have
(different NK values or forced picks give different compositions, and the same composition from two runs is the same
player). The fit gives each player a strength (log scale, 0 = average) and its expected win rate against an average
side; per nation, the composition nearest 50% is marked `*`. This is how the December `NK` and `PRESET_N` values were
chosen: find the composition that plays even, then the `NK` value that produces it, then confirm with a fresh
round-robin. All against all results are skipped.

## How long it takes

Measured 13 Dec 2026 in a Linux cloud session (4 cores shared with other work, 3 workers):

| Run | Battles | Time |
|---|---|---|
| 2 v 2 round-robin | 1,120 | 29 min (0.64 battles a second; 4.7 s of work a battle while the machine was busy, 3.3 s when quiet) |
| 20 battles (14 mixed 2 v 2, 6 all against all of 3) | 20 | under a minute |

Scale by the number of free cores: with 14 threads the December runs played about 2.5 battles a second. Battles with
more armies have more units and take longer; time a short list first (`--rounds 1`) before starting a long one.

## Results to reproduce

December 2026 (CLAUDE.md, all with the final NK values, Historical picks, computer on every side as `'peer'`):

| Run | Battles | Win rates |
|---|---|---|
| 2 v 2 round-robin | 1,120 (280 per nation) | Rome 58%, Qin 55, Vikings 51, Sparta 50, India 50, Persia 49, Athens 44, Macedon 43 |
| 3 v 3 round-robin | 840 (210 each) | Persia 56%, Rome 53, Vikings 53, Athens 50, India 50, Qin 49, Macedon 46, Sparta 44 |
| 4 v 4 round-robin | 672 (168 each) | India 61%, Rome 60, Qin 60, Macedon 47, Persia 44, Sparta 44, Vikings 43, Athens 42 |
| Mixed 2 v 2 | 400 | every nation 46-55% |

The seeds of December are lost, so a new run gives other battles: expect each nation within a few points, not the same
figure. Reproduction of 13 Dec 2026 (seed 2026, game at commit COMMIT_RR2):

RESULT_RR2
