# wantlist

A single-user, **deferred shopping researcher**. You type a vague buying idea
("a good fan to add to my indoor biking setup") and walk away. A background
worker researches it — Belgium-focused, EUR, whole-market (big players + specialists) —
and later you get 3–5 ranked picks with shop, ballpark price, reason, live link.
English summaries. Runs on a Raspberry Pi / OpenMediaVault at €0.

One npm package: Express + better-sqlite3 backend (`src/server/`), React +
Vite frontend (`src/client/`), research engine in `src/server/research/`,
shared types in `src/types/`.

## Build, lint, verify

```bash
npm install       # install deps (uses package-lock.json, commit it)
npm run build     # = typecheck && lint && vite build && tsc -p tsconfig.server.json  ← the verify step
npm test          # vitest: server tests in node, client tests in jsdom
```

Installs are **script-free**: `.npmrc` sets `ignore-scripts=true`.
`better-sqlite3` ships `prebuilds/<platform>.node` (glibc + musl, amd64 +
arm64), so nothing needs compiling, but npm would otherwise run its legacy
implicit `node-gyp rebuild` on every install, which wants python3/make/g++ and
discards the shipped binary. The Dockerfile relies on this; a dependency that
genuinely needs an install script cannot be added without revisiting `.npmrc`.

The server compiles with `tsc` (CommonJS) into `dist-server/server/` — `rootDir`
is `src/` because the server imports `src/types/` — so the entry point is
`dist-server/server/index.js` (`npm start`, the Dockerfile `CMD`).

Tests sit next to the code they test (`foo.ts` → `foo.test.ts`): server
tests run in node, client tests in jsdom (vitest `projects`). Shared test code
lives in one folder per side: `src/server/test/` (`helpers.ts`: temp
databases, fake results) and `src/client/test/` (setup, the in-memory API).
Use those rather than another local copy. The server build leaves both tests
and `src/server/test/` out. A browser end-to-end test, if one is ever added,
is the only kind that would get its own top-level folder (`e2e/`).

**Verification for every change is `npm run build && npm test`.** CI runs the
`check` job (`npm ci && npm run build && npm test`, `.github/workflows/ci.yml`)
on every PR and push to `main`. Every PR also runs the
**smoke** job (`.github/workflows/docker-build.yml`): build the image, boot it
without API keys, poll `/api/health`, and assert `/api/ideas` and the
cache headers (app shell `no-cache`, `/assets/*` immutable). On `main` the image
is then built natively per arch (amd64 + arm64 runners, no QEMU) and combined
into the multi-arch `ghcr.io/ackervekenbm/wantlist:latest` / `:<sha7>`.
A green `check` and `smoke` are required to merge. There is no other test suite.

## Copyright headers

The repo is public but **all rights reserved**: there is no `LICENSE` file on
purpose. Never add a licence, open-source or otherwise, without the owner.
Every tracked `.ts`, `.tsx`, `.js`, `.mjs` and `.css` file starts with

```ts
// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// All rights reserved.
```

(a `/* … */` block in CSS, after a shebang in scripts). `npm run lint` runs
`scripts/check-headers.mjs`, which fails on a tracked file without it; `node
scripts/check-headers.mjs --fix` adds it (files are checked once `git add`ed).

## Working docs stay out of the repo

Plans, specs, design mockups and screenshots are working documents: write them
locally (`docs/superpowers/` is git-ignored) or in the issue/PR, never commit
them. What outlives the work goes into the README, this file or
`docs/deploy/`.

## README upkeep (MANDATORY)

`README.md` is the project's public front page, so it has to match the app.
Before opening a PR, check the README against your change and update it in
the **same PR** when you add, remove or rename a feature, a control or a setting;
change a command, script, port, environment variable or image tag; or change
what is stored where. Keep its style: a banner, one-line tagline
and badges up top, short emoji highlights, detail in collapsible `<details>`
sections, plain user-facing wording, no internal jargon. The banner is
`scripts/banner.html`, rendered to `docs/banner.png` by `scripts/banner.mjs`
(Playwright installed with `--no-save`, deliberately not a dependency);
re-render it when its wording or the icon changes. Anything shown in it is
invented, never real data. If nothing in the README is affected, strike it through in the PR checklist.
AGENTS.md (architecture) and `docs/deploy/` (deployment) follow the
same rule.

## Issue-first workflow (MANDATORY)

Before starting any new work item, create a GitHub issue:

```bash
gh issue create --title "<what>" --body "..."   # → gives an issue number
```

- Name the branch `fix/...`, `feat/...` or `chore/...` (one per issue).
- Put `Fixes #<n>` on its own line in the PR body so the issue auto-closes on merge.
- One issue, one PR, branched off the latest `main`. Every PR targets `main`
  (`Fixes #<n>` only closes issues from there; CI runs on every PR, stacked
  ones included).
- Don't stack by default. Work that needs an unmerged PR goes into that PR, as
  its own commit with its own `Fixes #<n>` line, or waits until it has merged.
- When a stack is unavoidable, keep it small and say "merge #<n> first" in the
  PR body. A squash lands the lower PR as a new commit, so the next PR conflicts
  wherever it edits those lines again. Right after each merge, rebase the next
  branch with `git fetch && git rebase origin/main` (git skips the commit that
  already landed; add `--update-refs` from the top branch to move the whole
  stack), then `git push --force-with-lease`. If the merged PR had several
  commits, git can't match its squash: use
  `git rebase --onto origin/main <old tip of the merged branch>`.

## Git / PR conventions

- `main` is protected (ruleset `main-branch-protection`): **no direct pushes**,
  linear history, and every change lands via a pull request and a **squash
  merge** (the only merge method). Required checks: `check` and `smoke`, on a
  branch that is up to date with `main` (the PR's **Update branch** button, or
  a rebase).
- After merging, GitHub auto-deletes the head branch (`delete-branch-on-merge` is on).
- Pattern: create branch → implement → update README/docs → `npm run build && npm test` → push → `gh pr create`
  → merge once the checks pass. Use `gh pr merge --squash` when asked to merge.
- **Never merge your own PR.** Ready PRs are handed over to a reviewer to merge;
  if the author merges, the other party reviews the squash only after the fact.
- Every PR body follows `.github/pull_request_template.md`, also with
  `gh pr create --body`: tick what is done, tick and ~~strike through~~ what
  does not apply, and drop the "After merge" section when there is nothing to do.
- Commit messages are imperative, single-paragraph (plus context lines), and
  reference the fix: `Fixes #<n>`.
- **Branch hygiene** — keep the workspace tidy:
  - Always branch off the latest `main` before starting new work.
  - After a PR lands (squash merged), GitHub auto-deletes the remote branch.
    Also delete the local branch afterwards:
    `git checkout main && git fetch --prune && git branch -D <branch>`.
  - Periodically prune stale local branches whose remotes are already gone:
    `git fetch --prune && git for-each-ref --format='%(refname:short) %(upstream:track)' refs/heads | grep gone`.
    Keep the workspace down to `main` plus active work branches.

## Architecture

- `src/server/index.ts` — bootstrap only: env, DB, requeue ideas a restart
  interrupted (`recoverInterrupted`), engine + worker, `listen` on
  `0.0.0.0:3000` (`HOST`/`PORT`), and a SIGTERM/SIGINT shutdown that stops the
  worker, drains the server and closes the DB.
- `src/server/app.ts` — `createApp({db, worker, missingKeys, clientDist})`:
  every `/api/*` route, JSON 404s/400s/500s, and the built client
  (`/assets/*` immutable, the shell `no-cache`, SPA fallback). Route tests drive
  it with supertest (`app.test.ts`), no listening socket. Every request first
  passes `hostGuard` (`guard.ts`): only `localhost`, IP addresses and
  `ALLOWED_HOSTS` get an answer, which closes DNS rebinding. Then
  `jsonPostsOnly` refuses a POST without `Content-Type: application/json`, also
  one without a body, so another website can't send it (in tests: `.type('json')`).
  Reactions and rounds: `PATCH /api/picks/:id` (`reaction`, `reason`; on a hunt
  offer also `delivery`, your own cost in euros or null to clear: `setOfferDelivery`
  keeps the shop page's in `OfferFacts.foundDelivery` and re-ranks that hunt round
  with `rankOffers`);
  `PATCH /api/ideas/:id` also takes `title` (null hands naming back to the
  model) and `preferences`; `POST /api/ideas/:id/refine` needs a reaction or an
  edited preference (400 otherwise), `POST …/rerun` does not. Both answer 202,
  and 409 while the idea is researching.
- `src/server/db.ts` — better-sqlite3 (WAL) in `data/wantlist.db` (`DATA_DIR`).
  Tables `ideas` and `picks`. A pick belongs to a `round` (1, 2, …) and carries
  the owner's `reaction` (`no` / `maybe` / `yes`) and `reason`. An idea keeps
  its `round` counter, `preferences` (`summary`, `mustHaves`, `avoid`, `likes`,
  with `preferences_edited` once the owner touches them), a model-written
  `title` (`title_by_owner` once renamed) and `fresh_since_round` (set when the
  text is reworded). Migrations are an append-only list counted by
  `PRAGMA user_version`; each step must also tolerate databases from before
  versioning. Migration 5 adds all of this and turns the old flat
  `summary` / `criteria` into `preferences`. Idea lifecycle: `queued` →
  `researching` (`claimIdea`) → `done` (`completeIdea`: the new round's picks,
  brief and status in one transaction) or a failure (`failIdea`): back to
  `queued` with `next_attempt_at` when it will be retried, else `error`.
  Migration 6 adds `error_kind` (`nothing-new` / `stopped`, surfaced as the
  idea's `errorKind`): the worker passes it to `failIdea`, which stores it only
  when the idea stops at `error` (`no-results` errors are `nothing-new`, every
  other stop `stopped`); `completeIdea` and `requeueIdea` clear it, and the
  migration backfills existing error rows from their message. The client's
  Needs you list reads it. The retry cap is `RETRY_MAX_ATTEMPTS` (5, in
  `src/types/limits.ts`), shared by the worker and the status card.
  Picks are never deleted by a re-run: each round adds its own, so a failed
  refresh loses nothing. `updateIdea` throws `BusyError` (409) for a reworded
  text or a preferences edit while researching. `requeueIdea` (refine, research
  again) puts the idea back on the wanted list. `reactToPick` saves or clears a
  reaction (clearing drops the reason). All timestamps leave the API as
  ISO-8601 UTC.
- Hunt mode (migration 7). An idea has a `mode` (`explore` / `hunt`, with
  `mode_by_owner` once the owner switches it), a JSON `target` (`HuntTarget`:
  product, variant, condition, exclude, unit; `target_by_owner` once edited)
  and `refill` (null = unknown, the model's guess, then the owner's answer).
  The target's optional `quantity` (2–99, `QUANTITY_MAX`; absent = one) is set
  only by the owner. A
  pick has a `kind` (`pick` / `offer`) and, for offers, `offer` (`OfferFacts`:
  match, packs, delivery, `bulk` tiers, delivered, perUnit, group...); a hunt offer is one pick
  row with one supplier and its round is the hunt run. Table `purchases`
  (`ON DELETE CASCADE`): shop, the target's `variant` at that time (migration 9), packs, units, `paid` incl. delivery, `per_unit`.
  Covered (the Pantry) is `mode = 'hunt' AND list = 'bought' AND refill = 1`,
  not a fourth list value (the `list` CHECK cannot change). `startHunt` switches
  to hunt (owner's choice) and queues a run, drafting the target from a pick
  (condition from the idea's words, else new) and clears the `bought` snapshot;
  it also stores that pick's shops in `hunt_from` (migration 8, `HuntSource[]`,
  read by `huntSources`; the worker passes them as `huntFrom` on every run); `recordPurchase` writes the
  purchase, the `bought` snapshot, `list = 'bought'` and `refill`;
  `runningLow` (covered only) clears the snapshot and re-queues; `moveToPantry` turns any bought idea into a covered one (hunt, owner's choice, `refill = 1`, target drafted from the
  `bought` snapshot when it has none, `hunt_from` from it when empty; no run queued); `undoPurchase` deletes one and, if it
  was the newest, puts the idea back on wanted. Routes: `PATCH /api/ideas/:id`
  also takes `mode` and `target` (409 while researching); `POST
  /api/ideas/:id/hunt` `{pickId}` (202), `POST …/purchases` `{pickId|null, paid,
  refill}` (201), `POST …/running-low` (202; 409 unless covered and idle), `POST …/pantry` (200; 409 unless bought and idle),
  `DELETE /api/purchases/:id` (the undo). A purchase also takes `quantity`
  (packs × quantity are stored, per item price whenever that is above one).
  A PATCH with a `target` re-ranks the newest hunt round in place
  (`rerankHunt`), so a new quantity needs no run.
- `src/server/worker.ts` — in-process worker with per-instance state. A pass
  first requeues an idea the last one could not save (still `researching`), then
  researches the **due** ideas one at a time, oldest first, until none is left.
  It sleeps until the earlier of the next scheduled retry or
  `WORKER_INTERVAL_MS` (default 15 min); adding, re-running or refining an idea
  calls `kick()`, and a kick during a pass queues a follow-up pass. Retry policy
  (`retryAt`): only retryable `ModelError`s retry, 15 min doubling to 6 h, at
  most 5 attempts, never before a quota reset the router reports; when every
  model is out of quota the pass stops early. Each pass hands the engine the
  idea's `title` and its `history`. `state().current` carries the research step
  the pipeline reports, shown live on the card.
- `src/server/history.ts` — `buildHistory(idea)`, what a round learns from:
  `null` before round 1. A reworded idea (`fresh_since_round`) that has no
  preferences yet runs in `fresh` mode: only its `no` picks, for exclusion.
  Otherwise `learn` mode: the preferences plus the picks since the last reword,
  and every `no` pick.
- `src/server/research/pipeline.ts` — `PipelineEngine` implements `ResearchEngine`
  with a **no-grounding** flow. Round 1, or a reworded idea with no preferences yet, plans (queries, title,
  preferences); otherwise a **learn** step runs first ("learning from your reactions"):
  reactions and reasons become preferences and new queries, and the owner's
  edited items are kept word-for-word (`keepOwnerItems`). Then: Serper search →
  candidate selection (5–8, `MAX_CANDIDATES`) → read every candidate page →
  until 6 product pages are read (`ENOUGH_PAGES`), at most 3 shortlist passes
  (`MAX_PASSES`): a category page's `links` go to the next shortlist, and with
  nothing left to browse the search-again step (`MORE_QUERIES_SYSTEM`, never a
  query already tried) searches again; a failing later pass only ends the loop →
  verify (at most 12 read candidates, `MAX_VERIFY`; an empty list ends the
  round with nothing to show, never the unverified shortlist) → **offer check**. It
  returns the brief (title + preferences, stored on the idea) with the round's
  picks.
  Exclusion: every product shown since the last reword, plus every one marked
  No way, is left out. Search hits are dropped by URL
  before they count toward the 24-row cap; candidates and picks by any supplier
  URL or normalized title; the verifier's `repeatOf` flag catches the rest.
  When only products the owner has already seen turn up, the round throws
  `NOTHING_NEW` ("Nothing new found. Loosen a criterion or reword the idea.",
  kind `no-results`, no retry).
  The offer check opens every surviving offer's page once (a per-run
  `PageCache`, so pages read for verification are reused; 6 in flight): dead
  offers are dropped, and price, stock, photo and rating are taken from the
  shop page's own product data (`checked: true`) over what search or the model
  saw. Offers sort in stock → priced → cheapest; picks sold out everywhere are
  dropped unless nothing else is left, otherwise the model's ranking stands.
  Every model step carries `SHOP_RULES` (consumer shops delivering to
  Belgium, Dutch ones on par with Belgian ones; no trade/horeca/wholesale, import resellers or far-away shops for
  everyday items); candidates and verify also carry `PICK_RULES`
  (known brands with reviews and a known price first, English why/caveat,
  no unbacked claims); shopping queries are Dutch and Serper runs `gl=be`,
  `hl=nl`.
  Gemini cannot browse on the free tier, so all real searching/reading happens
  server-side. Each step reports a human-readable `onProgress` step. When
  every query fails, the most telling search error is rethrown (a refused
  Serper key or spent credits beats "no results").
- Hunt research: the worker passes `mode`, `modeByOwner`, `target` and
  `targetByOwner` in the `ResearchRequest`; the plan step also guesses mode,
  target and refill (never re-guessed once owner-set), and a hunt continues in the
  same run. `research/hunt.ts` (`runHunt`): queries for the exact target →
  search (nothing excluded: re-hunting should find the same shops) → the model
  selects offer URLs from the results, plus the `huntFrom` shops → pages read
  once through the `PageCache`; a page that can't be read (`unknown`) skips the
  model and is listed as an unchecked offer with the `UNREADABLE` note, never best
  → shop pages that the readable pages' affiliate links carry in the query are
  read too (`referralTargets` in `http.ts`, `Page.referrals`; at most 3 per
  hunt; an unreadable one is dropped) → one model call returns `OfferFacts` per
  readable page (only what the page states; delivery `unknown` otherwise;
  `stock` as the text states it; `bulk` volume prices, a count from 2 with a
  price each or a percentage off; pages flagged `referral`, which only send
  buyers on to another shop, are dropped) → price and stock from the shop's
  product data, stock from the text only when the data has none →
  `rank.ts`. `rankOffers` is pure code: with a target `quantity` each offer is
  priced for that many at its bulk price (`priceEach`), then `deliveredPrice`
  (free / paid / free-over threshold, judged on that total), per-unit when `target.unit` is set and packs differ,
  eligibility for best (exact match, checked price, in stock, deliverable), and
  groups `best` · `exact` · `unavailable` (pick-up only / no delivery to
  Belgium) · `mismatch`. No eligible offer throws `HUNT_NOTHING` (`no-results`).
  `src/types/bulk.ts` (`deliveredPrice`, `priceEach`, `freeDeliveryAt`) is
  shared with the client, which shows the free-delivery count
  (`freeDeliveryHint`) and fills in `BoughtSheet` from it.
  `huntPrompts.ts` holds the select and offer-facts prompts, schemas and
  normalizers; `shared.ts` the search and page helpers both pipelines use
  (`searchAll`, `checkedSupplier`, `mapLimit`).
- `src/server/research/errors.ts` — `ResearchError` with a `kind` that decides
  what happens next (table in the file): `transient` / `quota` / `invalid`
  retry, `unavailable` / `blocked` / `no-results` stop. Providers and the
  search layer only ever throw these.
- `src/server/research/llm.ts` — `LlmProvider` and `ModelRouter`, an ordered
  fallback chain. Per entry: `quota` benches it until the reported reset (an
  hour if none) and advances at once; `unavailable` (404 model, refused key)
  benches it for a day; `transient` backs off on the same entry (max 3,
  and never longer than `MAX_RETRY_WAIT_MS`, 60 s) then advances; `invalid` advances; `blocked` fails the call.
  `generate(args, parse)` runs the step's normalizer inside the router, so an
  answer the normalizer rejects (no queries, no candidate from the result set)
  tries the next model. All benched: wait if the earliest reset is ≤ 90 s
  (per-minute limits), else throw `allModelsOut` with the time to that reset,
  which the worker uses as the retry time. `health()` feeds `/api/status` (each `ModelHealth` also carries `provider`, `model`,
  `modelSource`, `lastError` and `limits`, read from `OpenAiCompatProvider.limits()`;
  `keys` says which API keys are set, never their values).
- `src/server/research/gemini.ts` — `GeminiProvider` (raw `fetch`, key in the
  `x-goog-api-key` header). 429s are classified from the body
  (`parseGoogleError`: QuotaFailure `quotaId`, RetryInfo `retryDelay`):
  per-day quota → bench until **midnight Pacific** (Gemini's reset), per-minute
  → bench for `retryDelay`. 3.x grounding-with-search is paid-only, 2.5-flash is
  retired for new users (see Platform caveats).
- `src/server/research/prompts.ts` — prompts, response schemas, user-message
  builders and normalizers for the model steps (plan or learn, candidates,
  verify). Reactions, preference rules and the newest 40 earlier picks (numbered
  for `repeatOf`) are described here; `offers.ts` — URL normalization, supplier
  ordering, product de-duplication and the exclusion sets (`exclusionOf` /
  `isExcluded`); `json.ts` — `parseJsonLoose` for fenced/prose-wrapped JSON.
- `src/server/research/openai.ts` — generic OpenAI-compatible chat-completions
  provider (JSON via `response_format` + schema-in-prompt); Groq and
  OpenRouter are thin configs over it.
- `src/server/research/chain.ts` — builds the provider chain from env:
  `GEMINI_MODEL` (primary) → `MODEL_CHAIN` (Gemini fallbacks, default
  `gemini-3.8-flash,gemini-3.5-flash,gemini-3.1-flash-lite`) → optional
  `GROQ_API_KEY` → optional `OPENROUTER_API_KEY`. Each entry carries its `modelSource` (`default` / `env`); `apiKeys(env)` reports which keys are set, never values.
- `src/server/research/product.ts` — structured product data from a shop page:
  schema.org JSON-LD (`Product`, `@graph`, a `BuyAction`'s `object`, `ProductGroup` variants, `Offer` /
  `AggregateOffer`; EUR only; cheapest in-stock offer wins), OpenGraph /
  `product:*` meta and microdata `<meta>` / `<link itemprop>` as the fallback. `parsePriceEur` reads Belgian formats
  ("€ 1.299,00", "129,-"; a lone separator before exactly three digits is a
  thousands separator). Prices are numbers (EUR) everywhere from here on; rows
  stored before that still hold text and are parsed on read.
- `src/server/research/http.ts` — `fetchPage`: one GET (browser-like UA,
  nl-BE languages, 12 s, body capped at 1.5 MB; redirects are followed by hand
  and a hop to a private or reserved address is refused, so a page can't reach
  the home network; reading the HTML is cut off after 2 s, so a malformed page
  can't freeze the app) gives liveness, the visible
  text (page chrome dropped, `<main>` preferred) and the product data. Only
  404/410, a bounce to the home page, or a "not found" title count as
  **dead**; 401/403/429/5xx are bot walls or shop trouble and count as
  unknown, so big marketplaces are not dropped. A short "checking if you're
  human" / "just a moment..." page is a bot check and counts as unknown too,
  with no text. A page whose JSON-LD or OpenGraph makes it a list
  (`ItemList`, `CollectionPage`...) or an article (`BlogPosting`, `og:type
  article`...) with no product of its own, or a listing URL (Shopify
  `/collections/<name>` too), gets `kind` (`pageKindOf` in `product.ts`) and
  no product data; so does a page with no price of its own whose text shows
  12 or more different euro amounts (a category without list markup). A
  listing also carries `links` (`listingLinks`): up to 40 named links on its
  own site outside the page chrome, never listings, those below its path or
  with a several-word slug first. Explore browses those instead of verifying
  the page, and
  `checkedSupplier` never keeps an offer on one. Never throws.
- `src/client/` — React UI, the "Quote Slip" design: warm paper and ink, a
  dotted leader in every row (name, dots, figure) that grows into a perforated
  slip for a hunt's best offer, keycaps that press down, Bricolage Grotesque with
  DM Mono for aligned figures only; deep green means act / best / checked, brass
  means Hunt, rust / ochre / green are the reactions; 16 px gutters. The app icon (a brass magnifier with a
  price tag in its lens) is drawn once in `scripts/gen-icons.mjs`: `npm run icons`
  writes `public/favicon.svg`, `apple-touch-icon.png` and `icons/` (192, 512,
  maskable); commit the output. `public/manifest.webmanifest` names the app for a
  home-screen install (no service worker). `main.tsx` loads the
  bundled Bricolage Grotesque variable font (`@fontsource-variable/bricolage-grotesque`,
  no CDN). `lib/route.ts` is a hash router (`parseHash` / `toHash` /
  `useRoute`, `navigate`, `goHome`): `#/` home, `#/idea/<id>`,
  `#/lists/<wanted|bought|archived>`, `#/settings`. In-app moves push a history entry that
  remembers where it came from, so `BackLink` steps back when that was home
  (else replaces with home); Archive and Remove go home the same way.
  `App.tsx` wires route, `useIdeas` and the screens into `components/Shell.tsx`:
  two panes (list left, idea or lists right) that are always both in the DOM;
  CSS alone shows one below 900 px (the route picks); from 900 px nothing
  moves between routes: the `TopBar` is pinned full width, the left pane is
  always a sidebar with `+ New idea`, and on home the add box (still in the
  sidebar's DOM, so a draft survives) is shown centred in the empty right
  pane; `useRouteFocus` and `+ New idea` focus it on a PC home,
  with slots for a banner and the undo toast. `TopBar` holds the logo (a link
  home; on a PC it replaces `BackLink`, which is phone-only), the researcher
  chip (researching / queue / out of quota until… / research off) and the
  theme toggle (`lib/theme.ts`: system / light / dark, `data-theme` on
  `<html>` and the `theme-color` metas, stored in localStorage when available).
  Screens: `HomeScreen` (capture form, then **Needs you** / **With the
  researcher** / tiles for the lists, sorted by `lib/triage.ts`: `needOf`,
  `isWorking`, `quotaResetAt`, `shownTitle`, `stepOf`), `ListsScreen` (the
  three lists as tabs, with `BackLink`; `lib/filter.ts` filters lists above
  8), `SettingsScreen` (read-only models and keys, with `BackLink`: the chain grouped by provider with key state, dashboard links, bench state, last error and provider-reported limits; the gear in `TopBar` opens it; an **About** section from build-time constants: `__BUILD_SHA__`, `__BUILD_TIME__`, `__REPO__` from the image build's `COMMIT_SHA` / `BUILD_TIME` / `GITHUB_REPOSITORY` args ("development build" without them) and `__LICENSE__` from `package.json`'s `license`, "not chosen yet" while empty; `buildDefine` in `vite.config.mts`, shared with vitest, declared in `src/client/build.d.ts`) and `IdeaScreen`: `IdeaTitle` (rename), `StatusCard` (research step,
  retry count, errors; an archived idea gets its own card),
  `PreferencesPanel` (must-have / liked / avoid, one per line, editable),
  `PickDeck` (one `PickCard` at a time with pips and advance after a
  Yes; `ReactionBar`: No way and Kind of each open their own why box, tapping
  the active one clears it; checked price ✓ vs "≈" search price, stock, rating, caveat, other
  shops, "I bought this"), the `RefineBar` dock (needs a reaction or an
  edit), and `Keepers` (its own tab: a **Research / Keepers** switch appears above the deck with the first "yes" or "maybe" pick; Keepers lists every "yes" pick of every round as a `PickRow` with `detail`, i.e. photo, why and reason, then the "maybe" picks folded; the Research tab holds the deck, preferences, earlier rounds and the refine dock) and `EarlierRounds` (older
  rounds, folded), both built from `PickRow`. `Sheet` is a native
  `<dialog>` used for the idea menu and edit. `IdeaForm` (capture and edit; Enter
  submits, Shift+Enter is a new line; `parseBudget` mirrors the server's
  limits). `lib/format.ts` has `formatEur`, `clockTime`, `boughtLine` and
  `priceText`. `Leader` (dotted-leader line) and `Section` (titled section)
  are shared by every screen. `hooks/useIdeas.ts` owns all
  server state: polls every 5 s while research is queued or running, else
  every 60 s, and on tab focus; a removal is hidden at once and only DELETEd
  after a 6 s undo window (flushed with `keepalive` on `pagehide`). `react`
  is optimistic and rolls back on failure; `refine` and `rerun` queue a round.
  Styles: CSS tokens in `styles.css` (light default, dark from
  `prefers-color-scheme` or `data-theme="dark"`; `.sr` hides text visually); new styles use the `--*` tokens,
  never hardcoded colors; targets are at least 44 px and animation honours
  `prefers-reduced-motion`. Client tests sit next to the code (`*.test.tsx`,
  jsdom) and drive the real hook and components against an in-memory API
  (`src/client/test/fakeApi.ts`).
- Hunt UI: `ModeSwitch` (Explore / Hunt, disabled while researching) in the
  idea's top bar; `HuntView` composes `TargetPlate` (product, variant,
  condition, exclusions; edit in a `Sheet`), `OfferSlip` (best offer: delivered
  price, per unit, "x% less than last time"), `OfferList` (other shops and the
  folded unavailable / mismatch groups; every offer has **Delivery**, opening
  `DeliverySheet` for your own cost), `BoughtSheet` (paid, "Will you buy this
  again?", undo toast) and `CoveredStub` (covered since, what you paid or the `bought` snapshot, Running
  low). `lib/hunt.ts`: `offersOf` (newest hunt round), `exploreRounds`,
  `bestOffer`, `versusLast`. Hunt offers stay out of Keepers, earlier rounds and
  refine. **Hunt this one** sits on the pick card and Keepers row. Pantry is a
  route tab (`#/lists/pantry`, `ListTab` in `lib/route.ts`) and a home section:
  a filter over covered hunts, each with Running low.
- **Lists vs research status.** `list` (wanted / bought / archived) is the
  user's side and independent of `status`; only `wanted` ideas are
  researched (`dueIdeaIds`), and refining or re-running moves an idea back to
  wanted. `PATCH /api/ideas/:id` edits text / budget / notes / list / title /
  preferences; moving to bought with `boughtPickId` stores a snapshot of that
  pick, `boughtPickId: null` = bought something else. Budget and notes reach
  every prompt (`describeIdea` in `prompts.ts`).
- `src/server/partners/` — bill-discount partner programs, opt-in with
  `PARTNER_PROGRAMS` (comma-separated ids). `index.ts`: the `PartnerProgram`
  interface (`id`, `name`, `load(fetch, today)` → `PartnerShop`s: `hosts`,
  `names`, percentage `deals` with scope and promo end, the tracked-purchase
  `link`), the `PROGRAMS` registry and `Partners`: loads each program at boot
  and once a day, in memory only; a failed load keeps the last list (or none)
  and only logs. A shop URL matches by host (or subdomain), else when a name
  equals the bare host or its first label (`bol-com` ~ `bol.com`, `coolblue`
  ~ `coolblue.be`). `offerFor` gives the `PartnerOffer` (lowest and highest
  percent, scope and end date only for a single
  deal); with two programs the higher guaranteed rate wins. `app.ts` fills
  `supplier.partner` on every idea it serves (`withPartners`), never stored;
  the engine gets `partnerSaving`, which `rankOffers` subtracts from the
  delivered price when ordering hunt offers. `vikingDeals.ts`: Viking Deals
  from its public, unofficial listings endpoint: `affiliate` percentage deals
  only, a promo outside its dates falls back to its baseline, 0% rows dropped.
  New program: a loader file plus one entry in `PROGRAMS`. Client:
  `PartnerNote` (≈ price after the discount, rate, **Open via …**) on the
  pick card, the offer slip and other-shop rows.
- `scripts/spike.ts` — run the research engine against a real key without the
  UI: `npm run spike "some idea"`.

## Platform caveats (important)

- **No API keys in the repo.** `GEMINI_API_KEY` + `SERPER_API_KEY` come only
  from the environment (compose `.env` on the Pi, or `.env`/env var in dev).
  The repo is public.
- **Free-tier quotas move.** Google does not publish fixed limits; they are
  per-project and only visible in AI Studio (<https://ai.dev/rate-limit>). A
  brand-new project measured 20 requests/day per model (Sep 2026), growing as
  the project ages; the fallback chain multiplies that by its length.
- **No search grounding on the free tier.** Gemini 3.x grounding / search tools
  answer 429 without a billing account while plain generation on the same model
  works (re-verified Oct 2026), hence the server-side Serper search and page
  reading. The 2.5-flash line is retired for new users: it 404s on
  `generateContent` though the models list still shows it. Serper's free signup
  is 2,500 one-time credits (6 months; one idea ≈ 2–4 searches); DuckDuckGo HTML
  scraping was rejected (CAPTCHA for bots). Backoff on 429s,
  surface errors per idea instead of failing the run.
- research quality is only as good as the pass-1 prompt + acquired page text;
  the parsers deliberately **drop** anything unverifiable (invalid URLs,
  pass-2 URLs not in the candidate set) rather than trusting the model.
- Tests never touch the network: providers are tested with `fetch` stubbed
  (real Google/OpenAI error shapes), the pipeline with a scripted model, a fake
  search provider and `http.ts` mocked (`pipeline.test.ts`).

## Dependencies / Dependabot

- Every `updates:` entry in `.github/dependabot.yml` assigns its PRs to
  `ackervekenbm` (`assignees`), so each Dependabot PR notifies the maintainer.
  Keep it on any entry you add.
- Dependabot majors stay enabled. The `typescript` major is ignored in
  `.github/dependabot.yml` (TypeScript 7 is outside typescript-eslint's peer
  range); lift it once typescript-eslint supports it.
- Dependabot also watches GitHub Actions (pinned to commit SHAs, version in a
  comment) and the Docker base image (pinned by digest; Node majors are a
  deliberate move, so they are ignored there).
- Dependabot security alerts and security updates are on; a security update
  opens its own PR outside the weekly group. CodeQL (default setup) scans
  every PR.
- The runtime image is `node:22-alpine` and installs production dependencies
  only; `better-sqlite3` majors that change the native ABI or drop a musl
  prebuild are caught by the smoke job before merge.

## Deployment

One guide per route in `docs/deploy/` (`README.md` picks the route and states
the contract they share): the prebuilt image with plain Docker Compose
(`docker-compose.yml`, named volume), OpenMediaVault's Compose plugin, the
reference route (data in the plugin's Data folder, `wantlist-data`), Docker
built from a checkout, and bare Node under systemd. The settings table,
updating, rollback and backups are in `operations.md`, next to `https.md` and
`troubleshooting.md`. Keep the guides generic (no host names, IPs or other apps):
the owner's actual host setup is tracked outside this repo. Every setting the
server reads is passed through in both compose files as `${VAR:-}`: blank
means the app's default, so defaults live only in the code and the settings table.
The GHCR package is public, so the OMV plugin's **Pull** works anonymously.
The process runs as the image's unprivileged `node` user (uid 1000):
`docker-entrypoint.sh` starts as root only to hand `/app/data` to `node`
(files a root-run image or a restore left there) and then drops to it with
`su-exec`. The smoke job checks that the app runs as `node`, that a root-owned
volume (with a planted symlink, which must not be followed) is taken over and
boots, and that `--user 1000:1000` works.
Dev machine has no Docker — container builds are validated by CI on GitHub
runners.