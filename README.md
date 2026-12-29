<h1 align="center">
  <img src="docs/banner.png" width="860" alt="wantlist: type a vague buying idea and walk away; come back to a few good picks, checked at the shops">
</h1>

<p align="center">
  A self-hosted shopping researcher for Belgium that works while you don't.
</p>

<p align="center">
  <a href="https://github.com/ackervekenbm/wantlist/actions/workflows/ci.yml"><img src="https://github.com/ackervekenbm/wantlist/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://github.com/ackervekenbm/wantlist/actions/workflows/docker-build.yml"><img src="https://github.com/ackervekenbm/wantlist/actions/workflows/docker-build.yml/badge.svg?branch=main" alt="Docker image"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-blue" alt="License: AGPL-3.0-or-later"></a>
  <a href="https://github.com/ackervekenbm/wantlist/pkgs/container/wantlist"><img src="https://img.shields.io/badge/image-ghcr.io-2496ED?logo=docker&logoColor=white" alt="Image on GHCR"></a>
</p>

You know you need *something*: a quiet fan for the bike trainer, cozy slippers,
a citrus press that's easy to clean. You don't want to spend an evening
comparing webshops. Type the idea into wantlist, maybe with a budget, and walk
away. A background researcher searches the Belgian market, reads the product
pages and checks every offer at the shop. When you come back there are 3–5
picks waiting, each with a real price, stock, a photo, why it fits and one
honest caveat.

It runs in one small container on a Raspberry Pi or any other always-on box,
on free API tiers: €0 a month.

## Highlights

- ✍️ **Capture in one line.** A vague idea is enough. Add a budget and a must-have or two if you like.
- 🔎 **Researched in the background.** It plans searches, shortlists real products from the results and verifies them against the shop pages, while you do something else.
- 🇧🇪 **Shops you can actually order from.** Belgian shops and Dutch shops that deliver to Belgium, big marketplaces and specialists alike. No trade-only wholesalers, no import resellers, no far-away shops for everyday things.
- 💶 **Prices you can trust.** Every offer is opened at the shop: price and stock come from the shop itself, dead links are dropped, and sold-out products make way for ones you can buy.
- 👍 **React, then refine.** Mark each pick *No way*, *Kind of* or *Yes*, say what's off or missing, and the next round learns from it.
- 🧾 **Preferences you can see.** What the researcher understood (must-haves, things to avoid, things you like) is written out, and you can edit it.
- 🎯 **Hunt the exact thing.** Know exactly what to buy? Switch the idea to *Hunt* and it finds the cheapest real offer for that product, ranked by what you pay delivered. Refills come back with one tap.
- 🤝 **Your discount partners count.** Use a bill-discount program like Viking Deals? Partner shops show what you pay after it, with a link that makes the purchase count.
- 🛒 **Wanted, bought, archived.** *I bought this* keeps what you paid and where, and *Didn't buy it after all* puts a mistake back with its picks; only the wanted list is researched.
- 🎨 **Three styles.** Quote slip, Blueprint or Gift wrap, each in light and dark. A new user can pick one on the first screen, and change it later in **Settings**.
- 🔒 **Yours.** One SQLite file on your own server, no accounts, no tracking. API keys stay on the server.

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/home-phone.png" width="250" alt="The home screen on a phone: a box to add an idea and three ideas with new picks"><br><sub>Your ideas</sub></td>
    <td align="center"><img src="docs/screenshots/idea-phone.png" width="250" alt="An idea on a phone: a desk lamp with its price, stock, reason and caveat"><br><sub>One idea</sub></td>
    <td align="center"><img src="docs/screenshots/idea-phone-dark.png" width="250" alt="An idea in dark mode: a kettle, with No way, Kind of and Yes buttons"><br><sub>Dark mode</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/style-blueprint.png" width="205" alt="An idea on a phone in the Blueprint style"><br><sub>Blueprint</sub></td>
    <td align="center"><img src="docs/screenshots/style-blueprint-dark.png" width="205" alt="An idea on a phone in the Blueprint style in dark mode"><br><sub>Blueprint, dark</sub></td>
    <td align="center"><img src="docs/screenshots/style-gift-wrap.png" width="205" alt="An idea on a phone in the Gift wrap style"><br><sub>Gift wrap</sub></td>
    <td align="center"><img src="docs/screenshots/style-gift-wrap-dark.png" width="205" alt="An idea on a phone in the Gift wrap style in dark mode"><br><sub>Gift wrap, dark</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/idea-desktop.png" width="900" alt="wantlist on a desktop: the ideas on the left, the picks for a desk lamp on the right">
</p>

## Quick start

You need **Docker** and two free API keys, no credit card for either:
**Gemini** ([get a key](https://aistudio.google.com/apikey)) for the reasoning
and **Serper** ([get a key](https://serper.dev), 2,500 search credits that
last months of personal use) for the searches.

```bash
docker run -d --name wantlist -p 8091:3000 -v wantlist-data:/app/data \
  -e GEMINI_API_KEY=your-gemini-key -e SERPER_API_KEY=your-serper-key \
  --log-driver json-file --log-opt max-size=10m --log-opt max-file=3 \
  --restart unless-stopped ghcr.io/ackervekenbm/wantlist:latest
```

Open <http://localhost:8091> and add your first idea. The image is public and
built for `amd64` and `arm64`, so any 64-bit OS works, a Raspberry Pi
included. For Docker Compose and OpenMediaVault, see [Deployment](#deployment).

## Features in detail

<details>
<summary><strong>Capturing and editing ideas</strong></summary>

- **Enter** adds the idea, **Shift+Enter** starts a new line. **+ budget & must-haves** adds a ceiling in euro and the constraints that matter ("quiet, white, fits a small flat"); both steer every step of the research.
- The researcher gives each idea a short title. Rename it any time, or clear the name to hand it back. Your own words stay underneath.
- **Edit** changes the text, budget, notes or preferences. Rewording the idea starts it fresh: the learned preferences go, and only the picks you said no to still count against repeats.

</details>

<details>
<summary><strong>Picks, reactions and refine rounds</strong></summary>

- Picks come one card at a time, with dots to jump between them. React with **No way** (and say why not), **Kind of** (and say what's missing) or **Yes**; tap the active one again to clear it.
- **Refine** researches a new round from your reactions and preference edits. **Research again** does the same without needing a new reaction or edit first.
- Each round adds its own picks; earlier rounds fold away and are never deleted, so a failed round loses nothing. Once you have a *Yes* or *Kind of*, a **Research / Keepers** switch appears above the picks. **Keepers** is your shortlist for the final choice: every *Yes* from every round with its photo, price and why, and your *Kind of* picks folded underneath with your reason. Each one has **I bought this** and **Hunt this one**.
- A product you've already seen never comes back, at any shop. When a round finds nothing new, it says so and suggests loosening a criterion or rewording the idea.

</details>

<details>
<summary><strong>Prices, shops and the caveat</strong></summary>

- Every offer's page is opened. When the shop publishes product data (most do), price and stock come from the shop itself and the price is marked ✓; a price only seen in search shows as "≈".
- One product at several shops is one pick: **+2 shops** lists the other offers, cheapest in-stock offer first. Picks over your budget are flagged.
- Known brands with real reviews rank above anonymous marketplace products, without excluding them.
- Each pick carries one honest caveat, the thing to check before you buy ("loud on the top setting", "check size 36 is in stock").
- **Discount partners (optional).** If you use a program that gives part of a purchase back on a bill, like Mobile Vikings' *Viking Deals*, turn it on with `PARTNER_PROGRAMS` (see the [settings](docs/deploy/operations.md#settings)). An offer at a partner shop then says "≈ € 126,42 after Viking Deals · 2% back" (with a range when the rate depends on what you buy), and **Open via Viking Deals** starts the purchase on the partner page, which is what makes it count. Hunts rank offers on the price after the discount, so a partner wins a near-tie. The shop price stays the headline.

</details>

<details>
<summary><strong>Hunting an exact product</strong></summary>

- Every idea is in **Explore** (3–5 different products) or **Hunt** (one exact product, the cheapest offer). The first run guesses which from your text; the **Explore / Hunt** switch at the top of an idea overrules it. **Hunt this one** on a pick turns the idea into a hunt for that product, and your Explore rounds stay reachable. The shop that pick came from is always checked again, and a shop whose page can't be read (some block automated visits) is still listed, with a note to check it yourself.
- A hunt has a **target**: product, variant, condition (new, refurbished, used or any) and what doesn't count ("not Optimum"). It's drafted for you and editable.
- Offers are ranked by **what you pay delivered**: item price plus delivery. A delivery cost the shop doesn't state is never guessed: its **Delivery** line says "not shown". Found the real cost in the shop's cart? Tap **Delivery** on that offer and enter it (0 = free): the offers re-rank on the full price, and **Clear** brings back what the shop page said. When pack sizes differ, offers compare **per unit** (per vial, per kg).
- **Buying several at once.** When a shop has "free delivery over € 75", each offer says how many get you there ("Buy 12 for free delivery · € 6,59 each"). Volume prices the shop page shows ("6+ −5%", "12 for € 69") are listed too. Know how many you buy? Set **How many at once** on the target: every shop is then priced for that many, with its bulk price and free delivery included, and re-ranked straight away without a new hunt.
- The best offer gets a slip with a **Bought here** button; the other shops are listed below it. Pick-up only, no delivery to Belgium and "not the exact product" offers sit in folded groups, never on top. There's no reacting to offers: a hunt reads like a quote.
- **Bought here** records how many you bought and what you paid (both filled in for you) and asks "Will you buy this again?". Yes: the hunt is *covered* and waits in the **Pantry** (on the home screen and in the lists). No: it moves to Bought. Changed your mind, or bought it from Explore? **It's a refill: move to Pantry** on any bought idea puts it there. Every purchase is kept, so the next slip can say "9% less than last time", compared per item, so a dozen last time and one now still compare fairly.
- **Running low** on a covered hunt starts a new hunt in the background. Nothing is ever watched or re-hunted on its own.

</details>

<details>
<summary><strong>How the research works</strong></summary>

1. **Plan.** A model turns your idea, budget and must-haves into a few search queries (in Dutch, like the shops), a title and your preferences. From the second round it first learns from your reactions.
2. **Search.** Serper runs the queries on Google with Belgium as the region. Category and search pages are dropped, and so is everything you've already seen. A pick always links to a shop page you can buy from: a page that turns out to be a category, a review or a "best of" article once it's read never becomes a pick.
3. **Shortlist.** A model picks 5–8 products, and it can only use links that came back from the search.
4. **Browse and search again.** The server reads every shortlisted page. A shop's category page is browsed like you would: the products it lists go to the next shortlist. Still too few product pages? A model writes new queries and it searches again, up to three shortlists per round.
5. **Verify.** A model keeps only what the product pages support, with the why and the caveat.
6. **Check the offers.** Every remaining shop link is opened once for liveness, price, stock, photo and rating.

A hunt runs a variant of this: it plans queries for shops that sell exactly the target, opens up to 10 offer pages (and, when one is a comparison site, the shop page it links to instead), has a model read match, pack size, condition, delivery and bulk prices from each page, and ranks the offers in code by delivered price. It doesn't skip products you've seen, since finding the same shops again with today's prices is the point.

The models run on free tiers, so wantlist routes around their limits: several Gemini models (each with its own quota) and optional Groq or OpenRouter keys form a chain. A model that runs out sits out until its reset and the next one answers; when all of them are out, ideas wait instead of failing. Anything that needs you, like a missing key or spent search credits, says so on the idea.

</details>

<details>
<summary><strong>Phone and desktop</strong></summary>

The home screen sorts ideas into *Needs you* (picks to react to, a hunt's best offer, nothing new found, stopped), *With the researcher*, and the *Pantry* of covered hunts with their **Running low** buttons. On a phone you see one screen at a time; on a PC (900 px wide or more) the top bar and the list on the left stay put on every screen. Home puts the add box in the middle with the cursor already in it; open an idea and it takes that space. **+ New idea** or the wantlist logo brings the add box back. Light, dark or system theme is one tap in the top bar, and a removed idea can be undone for a few seconds.

</details>

## Where your data lives

Everything is in one SQLite file on your server (`/app/data/wantlist.db` in the
container): your ideas, budgets, notes, preferences, reactions, picks, hunt targets and offers, and
every purchase (what you paid, where, per unit). API keys live only in the server's environment, never in the
browser or the database. The browser keeps only your style and theme choice.
With a discount partner program turned on, the server also downloads that program's public partner list once a day and keeps it in memory; nothing about you is sent.

There is **no login**, so keep wantlist on your home network or tailnet, and
never forward a port to it from the internet. It answers to `localhost` and IP
addresses; list any other host name in `ALLOWED_HOSTS`, so a hostile website
can't reach it through a name of its own ([https.md](docs/deploy/https.md)).

## Deployment

One process serves the app, the API and the research worker; it needs to
stay on, because research happens while you're away. Pick a route in
[docs/deploy/](docs/deploy/README.md):

| Route | Guide |
|---|---|
| **Prebuilt image** with Docker Compose (start here) | [docker-image.md](docs/deploy/docker-image.md) |
| **OpenMediaVault** with its Compose plugin (the reference setup) | [openmediavault.md](docs/deploy/openmediavault.md) |
| **Docker**, built from a checkout | [from-source-docker.md](docs/deploy/from-source-docker.md) |
| **Bare Node** with systemd | [from-source-node.md](docs/deploy/from-source-node.md) |

Every setting (model chain, fallback keys, worker timing), updating, rollback and backups are in [operations.md](docs/deploy/operations.md); HTTPS behind a reverse proxy in [https.md](docs/deploy/https.md); fixes in [troubleshooting.md](docs/deploy/troubleshooting.md).

## Development

You need Node 22 or newer.

```bash
npm install
cp .env.example .env        # add GEMINI_API_KEY and SERPER_API_KEY
npm run dev                 # API on :3091, UI on :5174 (open this one)
```

```bash
npm run build               # type-check, lint, client build, server build
npm test                    # unit tests; no network, no keys needed
npm run spike "your idea"   # run the research engine against your keys, step by step
```

`npm run spike` prints every step, the brief and the picks without the UI: the
fastest way to judge research quality.

<details>
<summary><strong>Settings: style, models, keys and about</strong></summary>

The gear in the top bar opens Settings. Choose a style there, for that browser
only; the rest is read-only. It lists the research
models in the order they are tried, grouped by provider, with each provider's
API key (set or not) and a link to its usage dashboard. Every model shows
whether it is ready, out of quota until a time, or unavailable, and its last
error. Groq reports how many requests and tokens are left; OpenRouter only
sometimes (for example once you hit its limit); Gemini never, so check its dashboard. Keys and model names are changed in
your `.env`, then restart; a blank `GROQ_MODEL` or `OPENROUTER_MODEL` uses the
built-in default, marked "(default)" on the page.

At the bottom, **About** says which build is running (the commit, linked to
GitHub, and when it was built; "development build" when you run it yourself),
with links to the source, the issue tracker, the author and the license.

</details>

<details>
<summary><strong>Project structure</strong></summary>

```
src/
├── client/          React UI (the "Quote Slip" design): screens, components, hooks
├── server/          Express API, SQLite store, background worker
│   ├── research/    the research pipeline, model providers, search, shop-page reading
│   └── partners/    bill-discount partner programs (Viking Deals)
└── types/           types shared by client and server
scripts/             the research spike and the README banner
docs/                deployment guide, README banner
```

Tech stack: React 19 · TypeScript · Vite · Express 5 · better-sqlite3 ·
Vitest + Testing Library. Architecture, conventions and free-tier facts are in
[AGENTS.md](AGENTS.md) and the files it links to.

</details>

## Contributing

Issues and pull requests are welcome. Every change starts with an issue and
lands as one pull request with `Fixes #<n>`; `npm run build && npm test` must
pass, and the README and docs change in the same pull request when what they
describe changes. The details are in
[docs/agents/git-workflow.md](docs/agents/git-workflow.md). Security problems:
see [SECURITY.md](SECURITY.md).

## License

wantlist is free software under the
[GNU Affero General Public License v3.0 or later](LICENSE).
