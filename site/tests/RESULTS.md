# Test results

Every run that counts is written here with its date, the build's version and the measured numbers. The newest run comes first within each test. Computer: AMD Ryzen 7 5700X (8 cores, 16 threads), Windows 11, Node 24.14.

## T1 The battle itself (Node, no browser): `npm test`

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

## Fonts (step 1.5), 2 Dec 2026

Downloaded with the owner's yes into an empty folder, checked, then copied to `site/static/fonts/`. Microsoft Defender: no threats. Both font files start with `wOF2` and match the sizes Google's server gave; one variable file per family covers all the weights the game asks for. Latin subset; the game's other characters (Greek letters on the field, drawn in Georgia; → ★ ✓) are not in these fonts' Google files either.

| File | From | Bytes | SHA-256 |
|---|---|---|---|
| `cinzel-latin.woff2` (600-700) | fonts.gstatic.com/s/cinzel/v26/8vIJ7ww63mVu7gt79mT7.woff2 | 25,904 | 09941fb1c169c38fd414536b37690057fc01b3117a5c63dd6571186540c8f370 |
| `inter-latin.woff2` (400-700) | fonts.gstatic.com/s/inter/v20/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2 | 48,256 | 3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62 |
| `OFL-Cinzel.txt` | raw.githubusercontent.com/google/fonts/main/ofl/cinzel/OFL.txt | 4,383 | f2b3029aba64c378bf0963b62945eee15e564fe4330b934c8f2eb058282b5e83 |
| `OFL-Inter.txt` | raw.githubusercontent.com/google/fonts/main/ofl/inter/OFL.txt | 4,377 | 5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57 |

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
