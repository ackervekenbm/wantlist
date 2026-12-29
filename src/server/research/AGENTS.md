# Research engine notes

## Design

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
  `AggregateOffer`; EUR only; the page's own product before a list entry, the
  offer for this very URL before other variants, new before used, then the
  cheapest in stock), OpenGraph /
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
- `scripts/spike.ts` — run the research engine against a real key without the
  UI: `npm run spike "some idea"`.

## Platform caveats (important)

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
