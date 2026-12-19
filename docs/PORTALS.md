# Field of Kings and the games portals' rules

Report for issue #135, written 19 Dec 2026. It checks the game against CrazyGames' published requirements (the portal the business case names first, [BUSINESS-CASE.md](BUSINESS-CASE.md), way C) and, for comparison only, against Poki's. Nothing here is built; the portal version is #136, the submission #137, and both wait for the owner's decisions in #129.

## In short

- **The game itself passes almost every CrazyGames rule today.** It is tiny (about 155 KB to the first battle against a limit of 20 MB), starts fast (a battle is under way about 4.3 seconds after the page is opened, measured), is in English, has no adverts, no accounts, no links out, no fullscreen button of its own, no free-text chat, and keeps working when storage is blocked.
- **What fails is the wrapping, not the game.** The website forbids being shown inside another site's page (framing), the relay for online play only accepts pages from the site's own address, the invite link is the site's own address, players type their own names, and the About box promises "no tracking", which would not be true next to the portal's adverts. All of these belong to a separate portal build, as the business case planned.
- **Online play is the large part of the work.** CrazyGames asks for its own invite button, a "play with friends" flow that drops the first player straight into a private room, the CrazyGames user name shown in the game, and a way to switch chat off. Each has a natural place in the game's existing rooms and lobby.
- **Phones are the one thing the game cannot meet without changing how it plays.** It needs a mouse and a large screen; phones get a notice. CrazyGames does not require phones, but a desktop-only game is left out of the mobile part of the portal.
- **Money:** neither portal publishes a general revenue share. The figures that circulate (60% of advert money to the developer, payout from 100 euros a month) come from third parties; the 60% is tied to one game jam's terms. Poki's own page says exclusive deals run 7 years by default and pay 50% of earnings from players Poki brings.
- **Estimate for the portal version:** about four to six agent sessions (a large issue), plus the owner's time for the account, the cover pictures and the submission.

## How this was checked

**The portals' pages could not be opened from this session.** The cloud session's network does not reach `docs.crazygames.com`, `sdk.poki.com` or the third-party guides (the address does not resolve; it would have to be allowed in the session's network settings). Every rule below was therefore read from **web search results that quote the official pages** (searches on 19 Dec 2026). Each rule is marked:

- **[CG]**: the search result quoted or summarised CrazyGames' own requirement page named in the line.
- **[3rd]**: only third-party guides or other developers' notes said it; not confirmed on CrazyGames' pages.
- **[?]**: the official page is known to cover the topic, but its exact wording could not be seen.

So "every rule on the requirement pages has a line" holds only as far as the search results showed those pages. **Before #136 starts, someone with access should open the pages themselves** and add any rule missing here: https://docs.crazygames.com/requirements/intro/ , /technical/ , /gameplay/ , /ads/ , /multiplayer/ , /account-integration/ , /game-covers/ and the HTML5 SDK pages.

**What was measured on the game** (this branch, commit `d6fbd48`, `npm run build` in `site/`, Playwright's Chromium 159 window-less, the built site served by `tests/serve.mjs` on this machine):

| Measure | Result |
|---|---|
| Built page `dist/index.html` | 452,811 bytes; 112,552 compressed with brotli, 137,128 with gzip |
| Fonts | Cinzel 17,016 + Inter 25,260 bytes (already compressed) |
| Everything needed to play | about 155 KB (page + both fonts, 154,828 bytes as files). The browser test T3.6, which counts every byte sent, last recorded 158,331 bytes with both fonts at `main` 083cb62 (`site/tests/RESULTS.md`, "T3.6 target raised to 165 KB", 16 Dec 2026); target 165 KB (168,960 bytes) |
| Whole site folder | 13 files, 611,889 bytes (with the preview picture, icons, licences, the offline helper) |
| Page opened to "Play against the computer" ready | 1.06 s |
| Three clicks (Play, Next: deploy, Begin the battle) and the 3-second count: troops fighting | 4.3 s after the page was opened (local server, so no network time) |
| At 907 x 510 (a portal's desktop game frame, figure from third parties) | the game plays: no "window too small" notice; in battle the minimap, "Keys ?", sound and Concede buttons do not overlap and stay on screen |
| At 800 x 450 (a portal's mobile frame, figure from third parties) | the notice "needs a mouse and keyboard, and a window at least 800 by 500" covers the game |
| At 1280 x 720 and 1024 x 768 | plays, no overlaps (also T3.4 in RESULTS.md: no panels overlap at 1366 x 768 and 1024 x 768) |
| The main menu | longer than the window at every size tried (1,718 pixels of menu in a 476 to 1,046 pixel box): "Play against the computer" is below the fold and is reached by scrolling the menu |
| Battle speed at 30, 60, 144 frames a second | 1.005 / 1.001 / 1.000 of real time (RESULTS.md, T6.3) |
| Errors in the page | none in any of the runs above |

## The rules, one by one (CrazyGames)

Pass = the game meets it now (with how it was checked). Needs work = the portal build must add or change something, the game's play unchanged. Fail = not met, and meeting it would change how the game plays.

### Launch stages and the kit (requirements, introduction)

| Rule | Source | Verdict | Evidence or work |
|---|---|---|---|
| Basic Launch: a game can go live without changes for CrazyGames; the kit (SDK) is optional; no advertising money in this stage | [CG] intro | Pass | Nothing required. The game file as it is would run, once the framing and relay points under "Addresses and framing" are solved |
| Basic Launch: no outside adverts of any kind | [CG] intro, [3rd] | Pass | The game has none: no advert or tracking script; the site's content policy allows scripts only by their exact hash (`dist/_headers`, checked by `build-check.mjs`) |
| If the kit is used in Basic Launch, the "gameplay start" event is required, sent when the player can actually play (not in menus or loading) | [CG] intro | Needs work | Call it when the 3-second count ends (`countdown` reaches 0 in `stepOnce`) |
| Full Launch (adverts and revenue share): the kit is required, with gameplay start and stop events | [CG] intro, [3rd] | Needs work | See "The kit: what to call and when" |
| Full Launch: the data module for saving progress, where it applies | [CG] intro | Needs work (small) | The game saves menu choices and challenge results in the browser (`savePrefs`, `gaugamela.prefs`), every read and write in try/catch, so it works if storage is blocked (e2e group `storage`). In the portal build, save the same record through the kit's data module (third parties: 1 MB limit) |
| Full Launch: a mute setting from the portal is respected | [CG] intro | Needs work (small) | The game already has its own sound switches (`#sndSeg`, `N`, `#sndBtn`, `setSnd`); the portal's mute must call `setSnd(0)` and turn it back |
| Basic Launch lasts a trial period before review | [3rd] (one guide: at least 7 days and 500 plays, or 21 days; another: 2 weeks) | (information) | Not checked on CrazyGames' pages |
| Revenue share only for Full Launch games that use a current kit, show no other adverts, carry no other portal's branding and are original | [3rd] | Pass for the game | Original: everything made for this game (`CLAUDE.md`, ground rules); no other portal's branding; the condition on the kit is #136's job |

### Technical

| Rule | Source | Verdict | Evidence or work |
|---|---|---|---|
| First download 50 MB or less | [CG] technical | Pass | About 155 KB measured (above): 0.3% of the limit |
| First download 20 MB or less to be shown on the mobile home page | [CG] technical | Pass on size | 155 KB. (The game is not for phones: see "Phones") |
| How size is measured: with the kit, from start of loading to the first gameplay start; without it, all files | [CG] technical | Pass | All files together are 612 KB |
| Total size 250 MB or less | [CG] technical | Pass | 611,889 bytes, the whole built site |
| At most 1,500 files | [CG] technical | Pass | 13 files; the portal build needs fewer (no offline helper, manifest or icons) |
| Files hosted or loaded from outside: gameplay within 20 seconds | [CG] technical | Pass (only the relay is outside) | Fighting after 4.3 s locally (measured 19 Dec 2026); T3.6: menu usable after about 0.9 s on a fast line and 1.4 s on a 1.6 Mbit/s line (latest recorded run, `main` 083cb62, 16 Dec 2026, RESULTS.md "T3.6 target raised to 165 KB"; targets 2 s and 5 s). The game loads nothing from outside; online play connects to the relay only when a player hosts or joins |
| Desktop games play in landscape | [CG] technical | Pass | The game is landscape only; it plays at 907 x 510, 1024 x 768, 1280 x 720 (measured) |
| Supported orientations are declared at submission; no orientation lock code needed | [CG] technical | Pass | Declare landscape |
| Mobile games work in the CrazyGames app (fullscreen, safe areas) | [CG] technical | Not applicable unless phones are offered | Declare desktop only (see "Phones") |
| Mouse and keyboard expected; touch as well if mobile is supported | [CG] technical | Pass | Mouse and keys throughout; touch works on tablets (issue 26, e2e group `tablet` in Chromium and WebKit) |
| Do not decide on touch controls from touch detection alone (many laptops have touch screens) | [CG] technical | Pass | The touch extras show only on a touch-only screen (`any-pointer: coarse` without `fine`) or after the first real touch (`touchOn`); a laptop with a mouse keeps the mouse layout |
| If the game is locked to certain sites, allow `*.crazygames.com` and the app's addresses | [3rd] | Needs work | The site's pages forbid framing and the relay refuses other addresses: see "Addresses and framing" |
| The game works in a frame on the portal's domain with relative paths | [3rd] | Needs work | The page uses root paths (`/fonts/`, `/sw.js`, `/room/`, `/lobbies`, `/v`); the portal build must use relative paths for its own files and the full relay address for online play |
| A game in the portal's frame does not scroll the portal page; Escape is left free (the portal uses it to leave fullscreen); right-click menu blocked | [3rd] | Mostly pass | Escape is not used anywhere in the game (searched). The right-click menu is blocked on the field and minimap. Mouse wheel zoom stops the page scrolling (`preventDefault`). Space is stopped in battle. **Arrow keys** move the camera without stopping the browser's own scrolling: harmless on the site (the page never scrolls), but the portal build should stop them in its frame |

### Gameplay

| Rule | Source | Verdict | Evidence or work |
|---|---|---|---|
| English localisation; translations accurate | [CG] gameplay | Pass | Everything is in English; no other language |
| Content suitable for PEGI 12 (audience 13 and over) | [CG] gameplay | Pass, by judgement | Historical battles with small drawn figures; no blood or gore (the words do not occur in the game; men "fall" and "flee"). Not rated by anyone; the portal judges |
| No custom fullscreen button (the portal provides fullscreen) | [CG] gameplay | Pass | The game has no fullscreen button or call (searched for `fullscreen`) |
| Text and pictures readable in the portal's frame sizes (third parties: 907 x 510 desktop, 800 x 450 mobile, at a pixel ratio of 1) | [CG] gameplay (sizes [3rd]) | Pass at the desktop size, needs work for the menu | At 907 x 510 the battle screen fits with no overlaps (measured). The menu is 1,718 pixels tall and must be scrolled to reach Play: works, but a first-time player sees settings before the Play button. Portal build: put Play (and the lesson) at the top. Readability judged by the HUD layout only, not by eye |
| Physics behave the same at screen rates such as 144 and 165 Hz | [CG] gameplay | Pass at 144 Hz | Battle speed 1.000 of real time at 144 frames a second (T6.3); T1.2: computer battles at steps of 1/20 to 1/144 s differ by at most 13% in length and 5% in losses on average. 165 Hz not measured; steps are capped at 0.05 s, so any rate above 20 frames a second runs at true speed |
| Community links (Discord, own website) only in the menu, and never to a playable web version | [CG] gameplay | Needs work | The game file has no links out. The site's wrapper adds "About this game" (a dialog, no link out). But the game's own site *is* a playable web version, so the portal build must not link to it, and the invite link must be the portal's (below). The business case's "no links out" was stricter than the rule (corrected there) |
| Store links to desktop games only in the main menu or at the end of a demo; app store links never in the game | [CG] gameplay | Pass | None |
| No promotion of other games or platforms | [CG] gameplay | Pass | None |
| In-game purchases only by invitation, through CrazyGames' payment provider, only for signed-in players | [CG] in-game purchases | Not applicable | The game sells nothing. A Supporter pack (#138, #139) could not be sold inside the portal version except through CrazyGames' own system, by invitation |

### Adverts

| Rule | Source | Verdict | Evidence or work |
|---|---|---|---|
| Only adverts requested through the CrazyGames kit | [CG] ads | Pass now; rule for #136 | No adverts today; the portal build adds only the kit's |
| Midgame adverts at natural breaks (between levels or rounds) | [CG] ads | Needs work | Between battles only: see "Where an advert can go" |
| At most one midgame advert every 3 minutes (the kit paces them) | [CG] ads | Pass by design | A battle lasts 5 to 16 minutes; at most one advert per end screen |
| Rewarded adverts only when the player chooses to watch, for a reward | [CG] ads | Not used | Nothing in the game may make an army stronger (business case, rule 1), so no rewarded adverts are proposed |
| Not both a midgame and a rewarded advert at the same break | [CG] ads | Pass | Only midgame adverts proposed |
| The game works with an advert blocker | [CG] ads | Needs work (small) | The game needs nothing from adverts; the portal build must carry on when the kit or an advert fails or never answers (time-out, try/catch), as the site already does for its page-view count (`/v`, e2e group `about`) |
| Avoid pop-ups (they clash with fullscreen adverts and the portal's notices) | [CG] ads | Needs work | The site warns before leaving during an online battle (`beforeunload`, site only). In the portal the portal page owns leaving; drop the warning there. The phone notice and the About dialog of the site are not needed in the portal build |
| Sound starts only after the player's first input (browsers block sound before it; portals expect no sound on load) | [?] (browser rule; the portal's own wording not seen) | Pass | All sound is made in the page with Web Audio, no sound files. The audio engine is created only on the first `pointerdown` or `keydown` (`sndInit`, registered with `addEventListener(ev, sndInit, { capture: true })` for both events in `gaugamela-poc/index.html`), and not at all while all sound is off in the menu (`pref.snd` 0). It is suspended when the tab is hidden (`visibilitychange`: `suspend()`, resumed only if sound is on) and silenced by the menu switches, `N` and the Sound button (`setSnd`, `toggleSound`). Checked by reading the code; the e2e and soak runs report no page errors from it. Portal build: the portal's mute setting calls `setSnd(0)` and restores the player's choice when lifted; when an advert starts, suspend the audio engine (or `setSnd(0)`) and resume it when the advert ends or fails |
| Sound muted while an advert plays, and the game paused | [?] (usual kit behaviour; adstarted/adfinished events) | Needs work (small) | As in the line above: suspend the audio engine for the advert and resume after; between battles nothing runs that needs pausing |

### Multiplayer

| Rule | Source | Verdict | Evidence or work |
|---|---|---|---|
| CrazyGames user names shown in the game, so friends recognise each other | [CG] multiplayer | Needs work | The game shows typed names everywhere (`armyWho`, lobby, plates, report). Portal build: take the name from the kit's user module instead of `#nickIn`; guests (not signed in) still play, with a name made for them (for example "Guest 123"); the word filter (`nickOk`) stays for anything typed |
| Lobby sizes declared at submission | [CG] multiplayer | Pass | Up to 8 players (`LINEUP` 8 places), 2 to 8 armies |
| Invite links: if the game offers its own copyable invite link, it uses the kit's invite link | [CG] multiplayer | Needs work | Today the link is the site's address with the room in the `#` part (`room-shim.js`, `room.link`, `linkBox()`). Portal build: ask the kit for an invite link carrying the room id, and read the room id back from the kit's invite parameters when the page opens (where the site reads `location.hash`). Same rooms, same relay |
| "Instant multiplayer": a player who clicked the portal's "play with friends" is put straight into a new private room with default settings | [CG] multiplayer | Needs work | Today the host picks a mode, nation and field, then presses Host. Portal build: when the kit says instant multiplayer, open a team-battle lobby with the remembered or default choices at once (the same as pressing Host), show the invite. Play is unchanged |
| Keep rooms across rounds | [CG] intro (full implementation list) | Pass | Rematch, and "Back to the lobby (friends stay)" for the new modes (`hostToLobby`): friends keep their places |
| User room information for the portal (who is in which room) | [CG] intro (full implementation list) | Needs work (small) | Tell the kit when a room opens, who joined, and when it closes |
| Chat switched off when the portal's setting says so; moderation and a word filter for chat; CrazyGames may require chat off after complaints | [CG] multiplayer, FAQ | Pass with a small change | There is no free-text chat. Players send four fixed messages (`QUICK`: Attack here, Help me, Hold, Well fought) and map pings; names go through a word filter in public games. Portal build: with the "disable chat" setting, hide the quick messages to other people (computer allies may still answer) and filter every shown name, not only in public games |
| Players can always play as guests; no login of the game's own, no outside logins | [CG] account integration | Pass | The game has no accounts and no login at all |
| Signed-in players' progress linked to their CrazyGames account; their name and picture used | [CG] account integration | Needs work (small) | Progress is only the challenge best results and menu choices: save through the data module (above); name as above; a picture is optional to show |

### Cover pictures and listing

| Rule | Source | Verdict | Evidence or work |
|---|---|---|---|
| Cover pictures in landscape 16:9 and portrait 2:3; the full-size portrait one (1080p) is mandatory; a video is asked for | [CG] game covers (sizes partly [3rd]) | Needs work | None exist. The site's `preview.jpg` is 1200 x 630 (about 1.9:1) and from a real battle; new pictures can be taken the same way (`tests/serve.mjs --save`) |

## Phones

CrazyGames does not require mobile play: its FAQ says a game need not be mobile-first. But the game gives phones a notice instead of the game (`wrapper/page.js`: with a mouse, a window under 800 x 500; touch only, a screen whose shorter side is under 700 or longer side under 1000). Tablets play. A desktop-only listing is allowed; it is simply not shown in the mobile part of the portal, where many visitors are. Making phones work would change how the game plays (see the owner's list).

## The kit: what to call and when

Names as CrazyGames' HTML5 kit (version 3) calls them in other developers' notes ([3rd]; the exact calls must be read in the kit's own documentation before building):

| Moment in the game | Call | Where in the game |
|---|---|---|
| Page starts | load the kit's script, `init` | Before the menu is shown |
| Loading | loading start / loading stop | Around the first draw of the menu (the game is ready in about 1 s) |
| A battle starts | gameplay start | When the 3-second count ends (`stepOnce`, `countdown` reaches 0), also in the lesson and challenges |
| A battle stops | gameplay stop | At the end screen (`showEnd`), at Concede in solo, when a solo battle is paused with Space, when the page is hidden; start again on resume |
| Between battles | midgame advert | See next section |
| A good moment (a won battle, a challenge beaten) | "happy time" | `showEnd` with a win, `chalDone` with a new best |
| Online | invite link, invite parameters, instant multiplayer, room information | `linkBox`, page start, `hostBegin`, `onPeersN` |
| Player | user module (name, signed in or guest), data module (saved choices) | `needNick`, `savePrefs`, `loadPrefs` |
| Portal settings | mute, disable chat | `setSnd`, the `#chat` buttons and pings |

## Where an advert can go

Only between battles, never during one, never in the lobby while friends wait for the host:

- **After the end screen, when the player presses Rematch, Change your army or Main menu** (solo): one midgame advert, then the next screen. The end screen with the battle report stays readable first.
- **Before the lesson's and challenges' "Try again"**: the same.
- **Online:** an advert on one page holds up everyone else, since the host's page runs the battle and the rematch starts when everyone asks. Safest: on the host's "Back to the lobby" and on each page's own way to the main menu, not on Rematch; the kit's 3-minute pacing does the rest. To decide in #136.
- **Never**: during the countdown, the muster and deploy screens of an online game (friends are waiting), during a pause, or in the lesson's steps.

At one advert per battle of 5 to 16 minutes, the game shows far fewer adverts per hour of play than a portal's typical short game. This lowers income per player, not a rule.

## How the portal's invite maps onto the game's rooms

| Today on the site | In the portal version |
|---|---|
| Host makes a room; its id (six letters and digits) goes in the address after `#` | Same room id, same relay |
| "Send this link to your friends" copies `https://<site>/#ROOMID` | The kit's invite link with the room id as a parameter; CrazyGames' own invite button on its page does the same |
| A friend opening the link joins the room and sees the join list (`showJoinList`) | The page reads the room id from the kit's invite parameters and does exactly the same |
| Public games list (`Find a game`, `/lobbies`) | Can stay: it lists only lobbies of the same build, so portal players would meet portal players. Each entry shows the host's name (filtered) |
| Players type a name | CrazyGames name, or a made-up guest name |

## Addresses and framing: what the relay and the content policy must allow

- **Framing.** The site's pages forbid being shown inside another page (`frame-ancestors 'none'` and `X-Frame-Options: DENY` in `site/dist/_headers`). If the portal hosts the game's files itself (the usual way: a zip upload), those headers are not used and nothing changes on the site. If the portal were to frame a page from the site instead, that page would need `frame-ancestors https://*.crazygames.com` (and the app's addresses, [3rd]: `https://app.crazygames.com`) instead of `'none'`, and no `X-Frame-Options`. Recommendation: upload files; keep the site unframeable.
- **The relay.** `site/worker.js` refuses a WebSocket from any page whose address is not the site's own (403). The portal build's pages come from the portal's game address (not known until the game is uploaded; probably under `crazygames.com`), so the relay needs a short allow list of origins: the site's own, plus the portal's game addresses, nothing broader. The page-view count (`/v`) and visitor counts stay site-only.
- **The page's content policy** (if the portal build carries one): `connect-src` must name the relay's full address (`wss://` plus the site's or the own domain's address, #28), `script-src` must allow the kit's script from CrazyGames' address, and adverts load inside the kit's own frames.
- **The relay address in the page.** The stand-in builds the relay address from the page's own address (`room-shim.js`: `loc.host + '/room/'`); the portal build must put the site's address in instead.
- **Daily limits.** Portal players use the same free Cloudflare plan (business case, costs): about 200 to 300 online battles a day. A successful portal listing could reach that limit; the game then says "today's limit" (`onClose('today')`) and solo play goes on.

## Revenue share and payout terms, as published

| Term | CrazyGames | Poki |
|---|---|---|
| Who can join | Anyone can submit ([CG] FAQ, intro) | By invitation; the business case says "closed beta" (not re-checked) |
| Share of advert money | **Not published** by CrazyGames. Third parties report 60% of advert and 70% of purchase money to the developer, but tie those figures to the terms of one GameMaker web jam (2025 or 2026), not a general rate | Exclusive deals: 50% of the game's earnings when Poki brings the player (promotions, campaigns), per Poki's deals page as quoted in search results. Non-exclusive: a one-time flat licence fee, no revenue share |
| Exclusivity | Not required ([3rd]); third parties mention an optional bonus for a time of web exclusivity (one: 50% more for two months) | Exclusive deals bind the web version for **7 years** by default (Poki's deals page as quoted); one third party says 5 years |
| Payout | [3rd]: monthly through Tipalti, from 100 euros (smaller sums carry over), terms of up to 60 days, usually paid by the 10th of the following month | Not found |
| Pay per thousand plays | Not published by any portal | Not published |
| Other rules relevant to this game | Basic Launch earns nothing; adverts and pay start only after Full Launch ([CG] intro) | **No outside network requests** (Poki blocks them by default) and no other advert systems, per Poki's requirements page as quoted: the game's online play through its own relay would not work on Poki without Poki's agreement. Gameplay start on the player's first input; an advert (`commercialBreak`) only when going back into play; never two gameplay starts in a row; works in a private window |

## Estimate of the work for a portal version (#136)

A separate build beside the site's (`site/build.mjs`), from the same game file, as the business case planned. The game file would only gain hooks that do nothing without the kit (behind a flag that Classic never has), so Classic and the artifact page stay as they are.

| Part | Size |
|---|---|
| A portal build: files with relative paths, no service worker, manifest, phone notice, About box, page-view count or leave warning; the relay's full address; the kit's script | 1 session |
| Kit calls: loading, gameplay start and stop, happy time, mute, adverts between battles with sound off and a time-out when blocked | 1 session |
| Online: invite link and parameters, instant multiplayer, room information, CrazyGames names and guest names, chat setting | 1 to 2 sessions |
| The relay's allow list of origins and its tests (`unit-relay.mjs`) | part of a session |
| Menu: Play and the lesson at the top in the portal build | part of a session |
| Tests: a stand-in kit in the page (like the stand-in room), e2e checks for every call and the advert never during a battle; online games through the invite parameters | 1 session |
| Cover pictures (16:9 and 2:3) and a short video, from real battles | part of a session, the owner chooses |
| **Total** | **about 4 to 6 agent sessions**, plus the owner's account, listing text and submission (#137) |

## Rules the game cannot meet without changing how it plays (for the owner)

1. **Phones.** The mobile home page and the CrazyGames app need a game that plays on a phone. Field of Kings needs a mouse (or a tablet) and a screen of at least 800 x 500: dozens of small units, box selection, line drawing. Meeting it would mean a different control scheme and a phone layout. Not required; the cost is reach, not acceptance.
2. **Chat off by the portal's setting.** The four quick messages are part of team play. With the setting on, a team of friends could no longer send "Attack here" to each other (computer allies could still answer). Small, but it changes online team play.
3. **Instant multiplayer with default settings.** A "play with friends" click must open a room at once, before the host has chosen the mode, field or nation. The host can still change them in the lobby, so play is unchanged, but the first screen a party sees changes.
4. **Names come from the portal.** Players would no longer choose their names in the portal version (guests get a made-up name).
5. **Long battles and few adverts.** Not a rule, but the portal earns per advert shown: with adverts only between battles of 5 to 16 minutes, the game will earn less per hour played than short portal games. Shorter battles (the 8-minute clock, the Fast flood, the challenges) would show more adverts; that is a choice about how the game feels.
6. **Poki only:** no outside network requests means no online play through the game's own relay. On Poki the game would be solo only unless Poki agrees otherwise.

## Sources

Searched 19 Dec 2026; the pages themselves could not be opened from this session.

- CrazyGames, official: requirements https://docs.crazygames.com/requirements/intro/ , technical https://docs.crazygames.com/requirements/technical/ , gameplay https://docs.crazygames.com/requirements/gameplay/ , adverts https://docs.crazygames.com/requirements/ads/ , multiplayer https://docs.crazygames.com/requirements/multiplayer/ , account integration https://docs.crazygames.com/requirements/account-integration/ , game covers https://docs.crazygames.com/requirements/game-covers/ , in-game purchases https://docs.crazygames.com/sdk/in-game-purchases/ , FAQ https://docs.crazygames.com/faq/ , video adverts https://docs.crazygames.com/sdk/html5-v2/video-ads/ , user linking https://docs.crazygames.com/sdk/html5-v2/user-linking/
- CrazyGames, third parties (not confirmed by CrazyGames): https://app.cinevva.com/guides/publish-game-crazygames , https://portalready.world/portals/crazygames/ , https://playfox.org/news/indie-dev-revenue/ , https://playgama.com/blog/business-faqs/poki-vs-crazygames-vs-gamedistribution-revenue-share/ , https://wiki.gdevelop.io/gdevelop5/extensions/crazy-games-ad-api/ , https://defold.com/extension-crazygames/crazygames_api/ , https://dev.to/askbobbin/what-crazygames-poki-and-playgama-publish-about-first-load-size-and-loading-time-2hmd
- Poki: https://sdk.poki.com/deals , https://sdk.poki.com/requirements , https://sdk.poki.com/new-requirements.html , https://sdk.poki.com/html5 ; third party: https://playgama.com/blog/business-faqs/should-i-go-exclusive-with-one-web/
