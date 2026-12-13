# Guidelines for agents working on Field of Kings

Read this before you touch anything. It is the short list of rules that every issue assumes. The full background is in `CLAUDE.md` at the repository root; where the two disagree, `CLAUDE.md` wins and this file needs fixing.

Companion files: [INSTRUCTIONS.md](INSTRUCTIONS.md) (how to work an issue from start to finish) and [TESTING.md](TESTING.md) (which tests to run and the coverage rule).

## The project in five lines

- **Field of Kings** is an original real-time battle game for the browser, up to eight players.
- The whole game is one file: `gaugamela-poc/index.html` (HTML, CSS and JS; no build step, no dependencies).
- `site/` wraps that file into the public website (Cloudflare Workers) and holds the relay for online play and all tests.
- The same game file is also published as a shared artifact page. Both must keep working.
- The owner is not a programmer. Write to them in plain language and say what you measured.

## Rules that are never broken

1. **Never edit `gaugamela-poc/classic.html`.** It is the frozen reference.
2. **Classic must play exactly as `classic.html`.** Every new behaviour is guarded by `KIND !== 'classic'`, a rules flag that is off in Classic, or data Classic never has. Test T1.1 proves it (see TESTING.md).
3. **The game stays one self-contained file** with no `<!doctype>`, `<html>`, `<head>` or `<body>` tags, one `<script>`, and none of the words `mock`, `srcdoc`, `harness`, `__test`, `_mp-test` in it. `site/build.mjs` refuses a file that breaks this.
4. **Everything the website adds lives in `site/`.** Site-only game behaviour sits behind `net.room.link`.
5. **Only art and sound made for this game.** Never use, add or commit the original 2004 game's material (`Alexander_Win_ISO_EN/`, the zip, `Extracted Assets/`, `tools/`). Never run anything from it. Do not recreate its look, maps or campaigns. Sound is synthesised in the page; no sound files.
6. **Byte for byte.** `.gitattributes` says `* -text` and `index.html` has Windows line endings. Change only the lines you mean to change. Do not pass code containing `\n` through a shell heredoc; write scripts to a file and run them.
7. **Keep the old names** that are kept on purpose: the folder `gaugamela-poc/`, the storage key `gaugamela.prefs`, the "Plain of Gaugamela" battlefield.
8. **Online rules are identical on every page.** `rules`, `validateSpec` and army building must give the same result on host and friends. The host simulates; friends draw replicas. A presence write must stay under 4,096 bytes.
9. **Random numbers.** Anything that only listens or draws (sound, effects) uses its own random numbers, never `Math.random`, so seeded battles stay identical.

## What only the owner decides

Stop and ask; never do these on your own:

- Deploying the site (`npx wrangler deploy`) or publishing the artifact page.
- Anything that costs money or needs an account (a domain, a paid plan, analytics).
- Changing a target number in a plan. A target changes only with the measured numbers and the reason written beside it.
- Heavy test runs on the owner's computer (see TESTING.md for which ones are heavy).
- How the game should feel: unit counts, clock lengths, default settings.

Issues labelled `needs-owner` contain such a decision. Do the preparation, then stop and report.

## Code style

- Find code by function name, not by line number. Line numbers in the plans have drifted.
- Follow the file's order of sections (listed in `CLAUDE.md`, "How the file is organised"). Put new code in the section it belongs to.
- Plain JavaScript, no frameworks, no new dependencies in the game file. Dev dependencies in `site/package.json` need a reason in the pull request.
- Short names and compact data on the network paths; clear names elsewhere.
- Text shown to players: plain English, sentence case, no jargon. If a new character is needed that the trimmed fonts lack, add it to the subset (`site/static/fonts/`, see `CLAUDE.md`).
- No tracking, no cookies, nothing sent anywhere except the relay. A player's name is typed by the player, never taken from an account.

## Documentation is part of the work

- When behaviour changes, update `CLAUDE.md` in the matching section (short, factual, with the date).
- When a planned item is done, tick it in its plan (`MULTIPLAYER-PLAN.md`, `IMPROVEMENTS-PLAN.md`, `WEBSITE-PLAN.md`) and in `docs/ROADMAP.md`.
- Measured numbers go into `site/tests/RESULTS.md` with the date and the commit.
