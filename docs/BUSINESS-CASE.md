# Field of Kings: a small business case

Written 19 Dec 2026 on the owner's request ("make a small business case so this project generates some income"). It says what could earn money, what it would cost, what to expect, and in which order to try. The work that follows from it is the third roadmap in [ROADMAP.md](ROADMAP.md) (M10 to M12, issues #129 to #140).

Nothing here is decided. Every step that costs money, needs an account or changes what players see is the owner's decision (#129).

**How sure the numbers are.** Prices and terms were looked up by web search on 19 Dec 2026 (sources at the end); where a figure comes from memory or from a third party it says so. The income figures are estimates built on assumptions, written out so they can be replaced by measured numbers. The game has no measured audience yet: the visitor counts (#30) are built but not deployed.

## In short

- The game costs nothing to run today and would cost about 15 to 75 euros a year when earning. The real cost is the owner's time.
- What limits income is the number of players, not the way of charging. The site has no audience yet, so the first job is to get one and measure it.
- A realistic first year is **tens to a few hundred euros**; about 1,000 euros if a games portal accepts the game and it finds players there; more only if it does unusually well. This is pocket money that could grow, not a salary.
- Recommended order: go live and measure (free), take tips and list on itch.io (free), a portal version with adverts between battles (the route most likely to bring both players and money), then a one-time Supporter pack. Steam only if those show demand.
- Settle the name first (#13). Earning money under a name raises the cost of having to change it later.

## What there is to sell

A real-time battle game in the browser for up to eight players: eight nations, four modes, three challenges, a lesson, sound. A friend joins by a link, with no install and no account, and everything needed to play weighs about 155 KB (measured 19 Dec 2026, [PORTALS.md](PORTALS.md)). Few games offer eight-player battles that start this fast.

Everything in it was made for it: the art is drawn by the game's code, the sound is synthesised, the fonts are under the Open Font License. So nothing in it belongs to anyone else, which is what makes selling it possible at all.

Likely players: groups of friends who want a quick battle together, and people who like history and strategy games.

What works against it:

- It is made for a mouse and a large screen. Phones get a notice; tablets play. Games portals have many phone visitors.
- A battle takes 5 to 16 minutes, long for a portal game.
- Online play needs friends at the same time. The public games list (#29) helps, once deployed.
- Nobody knows the game yet.

## What stays true whatever is chosen

1. **Playing stays free and fair.** All nations, all modes and online play stay free. Nothing sold makes an army stronger. A game that needs friends dies if friends must pay to join.
2. **The site keeps its promise**: no cookies, nothing kept about a person. So no advertising scripts on the game's own site. Adverts appear only in a separate portal version, shown by the portal under the portal's own rules.
3. **Only material made for this game**, as now.
4. **The game is not sold on another game's name.** Store pages and descriptions do not mention the 2004 game or its publisher.
5. Classic plays as before; the shared artifact page carries no payment or advert.

## Ways to earn, compared

| Way | What it is | Work | Cost | Expected income | Verdict |
|---|---|---|---|---|---|
| A. Tips | A "Support the game" link (Ko-fi or similar) in About and on the end screen of the site | Small | None | Low: a few euros a month until there is an audience | Do first |
| B. itch.io | The game listed free with "pay what you want"; itch.io also brings some players | Small to medium | None; itch.io takes 10% by default plus about 2.9% + 0.30 payment fees | Low | Do early |
| C. Games portal | A version for a portal such as CrazyGames, with the portal's adverts between battles; the portal shares the advert money | Large | None | The best chance: the portal brings the players | Do second |
| D. Supporter pack | One payment of about 5 euros for looks only (banner emblems, colours, a supporter mark by the name) and extra solo battles | Large | Payment fees | Depends on audience: 0.2 to 0.5% of players is a common guess | After C shows players |
| E. Steam | A paid desktop edition (6 to 8 euros) with a solo campaign | Very large | 100 dollars once, returned after 1,000 dollars of sales; Steam keeps 30% | Uncertain: about two thirds of 2025's Steam releases earned under 1,000 dollars | Decide later, with numbers |
| F. Adverts on the own site | An advertising network on the game's page | Medium | Breaks the privacy promise | Very low at this size | No |
| G. Paying for strength, loot boxes, selling data | | | | | No |

### Notes on the portal route (C)

- **The full check is [PORTALS.md](PORTALS.md)** (#135, 19 Dec 2026): the game passes almost every CrazyGames rule today; what fails is the wrapping (framing, the relay's address check, the invite link, typed names, the About box's "no tracking"), and phones are the one rule it cannot meet without changing how it plays.
- **CrazyGames** takes submissions from anyone. A game starts in a "Basic Launch" without adverts and without pay; after a full review adverts go on and revenue is shared. The share is not published; third-party guides report about 60% of advert revenue to the developer, but tie that figure to the terms of one game jam, not a general rate. Paid monthly from 100 euros (third party, not confirmed by CrazyGames). Adverts must go through their kit; it has its own flow for inviting friends, a "play with friends" button that must drop the first player straight into a private room, and asks for CrazyGames user names in multiplayer games.
- **Poki** is by invitation (closed beta) and its exclusive deals bind the web version for 7 years by default, paying 50% of earnings from players Poki brings (Poki's deals page as quoted in search results); the alternative is a one-time flat licence fee. Poki blocks outside network requests by default, so the game's online play would need Poki's agreement. Do not sign an exclusive deal without a clear offer; Steam and app stores would stay free either way.
- The portal version is a second build beside the site's (`site/build.mjs`), not a change to the game file: the portal's kit, an advert only between battles (never during one), no link to the game's own site (CrazyGames allows community links in the menu, but not to a playable web version), the relay accepting the portal's address, and about 4 to 6 agent sessions of work (PORTALS.md). The game's small size and instant start suit portals well (fighting 4.3 s after the page opens, measured).
- No portal publishes what it pays per thousand plays. The figures below use 1.5 to 2 euros per thousand plays to the developer, a guess to be replaced by the first month's real figure.

### Notes on the Supporter pack (D)

- Sold through a "merchant of record" (itch.io, or a service such as Lemon Squeezy or Paddle), which charges the buyer, handles the sales tax of each country and pays out. This avoids the owner having to charge tax in every country.
- No accounts: the buyer gets a key, the site checks it and the browser remembers it.
- What is worth paying for has to be designed first (#138): looks alone may be too little, and a campaign of linked solo battles is also what a Steam edition would need.

## Costs

| Item | Cost | When |
|---|---|---|
| Hosting (Cloudflare, free plan) | 0 | Now. Carries roughly 200 to 300 online battles a day (estimate: about 100,000 relay requests a day, twenty messages counted as one, 300 to 500 requests a battle) |
| Hosting, paid plan | 5 dollars a month | Only if the free plan's daily limit is reached. Further use costs cents |
| Own domain (#28) | about 10 to 15 euros a year (from memory) | Before portals and stores, once the name is settled |
| Steam fee | 100 dollars once | Only for route E |
| Trademark registration | several hundred euros (from memory, not checked) | Optional; only if income makes the name worth protecting |
| Tax and registration | Depends on the owner's country | Before the first payout: ask an accountant how small side income is declared |
| Work | The owner's time; the agents' sprints | Throughout |

Money at risk in the first two steps: nothing but time.

## What to expect in the first year

Three cases. Each line is "players a month x share who pay x amount".

| | Low: site only, found by word of mouth | Middle: one portal accepts the game | High: the game does well on a portal |
|---|---|---|---|
| Site players a month | 500 | 3,000 | 15,000 |
| Tips (0.2% give 4 euros) | 4 | 24 | 120 |
| Portal plays a month | 0 | 30,000 | 300,000 |
| Portal adverts (1.5 to 2 euros per 1,000 plays) | 0 | 45 | 600 |
| Supporter pack (0.3% buy at 5 euros, about 4.20 after fees) | 0 | 38 | 190 |
| **A month** | **about 4** | **about 105** | **about 900** |
| **A year** | **about 50** | **about 1,000 to 1,300** | **about 10,000** |
| Costs a year | 0 to 15 | 15 to 75 | 75 |

The low case is the likeliest unless something is done to bring players. The middle case needs a portal to accept the game and the portal version to be built. The high case is rare and should not be planned on.

## Order and decision points

1. **Go live and measure** (M6 as planned, then M10). Deploy the current build, with visitor counts, and add counts of battles started and finished (#130). Make a page for strangers and a press kit (#131), terms and a privacy page (#132).
   *Decision point 1, after four weeks of counts:* how many people come, and how many of them play a battle to the end. If fewer than about half of those who start a battle finish it, improve the game's first minutes before anything else.
2. **First income, no cost** (M11). The support link (#133) and the itch.io listing (#134). In parallel the check against the portal's rules (#135), the portal version (#136) and the submission (#137).
   *Decision point 2, after the portal's first paid month:* the real pay per thousand plays replaces the guess in this file.
3. **Something to buy** (M12). The design note for the Supporter pack (#138), then the pack (#139), if decision point 2 shows at least a few thousand players a month.
4. **Steam** (#140): a report with the measured numbers; the owner decides. Sensible only if the pack sells (a hundred or more) or a portal shows a steady audience.

## Risks

| Risk | What to do |
|---|---|
| The name: "Field of Kings" was rated medium risk (#13: *King's Field*, *Field of Glory*) | Decide before any store or portal listing. Changing later costs listings, links and players' memory |
| Too few players | The portal and itch.io bring their own visitors; the press kit makes sharing easy |
| A portal refuses the game (long battles, mouse only) | The report ([PORTALS.md](PORTALS.md), #135) found no CrazyGames rule the game fails outright; phones are left out (not required). Challenges and the lesson are short solo content to lead with |
| Strangers in public games behave badly | Already limited: no free chat, names filtered, the host can remove a player |
| Hosting bills if the game grows fast | The free plan stops at its limit; the paid plan is chosen by the owner, and further use costs cents |
| Tax or legal mistakes with small income | One talk with an accountant before the first payout; a merchant of record for sales |
| Paying changes how the game feels | The five rules above; no sale touches strength |

## What the owner decides (#129)

1. Keep or change the name (#13), and take the domain (#28).
2. Which ways to try: the recommendation is A, B, C, then D.
3. Open the accounts: a tipping page, itch.io, the portal's developer account. Payouts go to the owner; no agent holds an account or a password.
4. Adverts between battles in the portal version: yes or no.
5. How side income is declared where the owner lives (accountant).

## Sources

Looked up 19 Dec 2026 by web search; terms change, so check again before signing anything.

- CrazyGames requirements, launch stages, adverts, multiplayer: https://docs.crazygames.com/requirements/intro/ , https://docs.crazygames.com/requirements/multiplayer/ , https://docs.crazygames.com/requirements/ads/ , https://docs.crazygames.com/faq/
- CrazyGames shares and payout (third party, not confirmed by CrazyGames): https://app.cinevva.com/guides/publish-game-crazygames , https://playfox.org/news/indie-dev-revenue/
- The rule-by-rule check with every source: [PORTALS.md](PORTALS.md)
- Poki deals and exclusivity: https://sdk.poki.com/deals , https://sdk.poki.com/requirements
- itch.io fees: https://itch.io/docs/creators/payments
- Cloudflare Durable Objects pricing (twenty incoming messages count as one request): https://developers.cloudflare.com/durable-objects/platform/pricing
- Steam fee: https://partner.steamgames.com/doc/gettingstarted/appfee ; 2025 releases under 1,000 dollars: https://www.pcgamer.com/games/with-over-13-000-new-games-on-steam-this-year-so-far-over-a-third-of-them-havent-even-made-enough-to-break-even-on-valves-submission-fee
- Pay per thousand plays: no portal publishes one (https://docs.crazygames.com/resources/ad-monetization-guide/ names the measure, not an amount)
