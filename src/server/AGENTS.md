# Server design notes

Routes, database and worker. The research engine and the partner programs have
their own `AGENTS.md` in `research/` and `partners/`.

- `src/server/index.ts` — bootstrap only: env, DB, engine + worker, `listen` on
  `0.0.0.0:3000` (`HOST`/`PORT`), and only once that worked: requeue ideas a
  restart interrupted (`recoverInterrupted`) and start the worker (a second
  start on a taken port must not touch them). Then a SIGTERM/SIGINT shutdown that stops the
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
  purchase, the `bought` snapshot, `list = 'bought'` and `refill`, and changes nothing
  when the same purchase arrives again while it is still the bought one;
  `runningLow` (covered only) clears the snapshot and re-queues; `moveToPantry` turns any bought idea into a covered one (hunt, owner's choice, `refill = 1`, target drafted from the
  `bought` snapshot when it has none, `hunt_from` from it when empty; no run queued); `undoPurchase` deletes one and, if it
  was the newest, puts the idea back on wanted. Routes: `PATCH /api/ideas/:id`
  also takes `mode` and `target` (409 while researching); `POST
  /api/ideas/:id/hunt` `{pickId}` (202), `POST …/purchases` `{pickId|null, paid,
  refill}` (201), `POST …/running-low` (202; 409 unless covered and idle), `POST …/pantry` (200; 409 unless bought and idle),
  `DELETE /api/purchases/:id` (the undo). A purchase also takes `quantity`
  (packs × quantity are stored, per item price whenever that is above one).
  A PATCH with a `target` re-ranks the newest hunt round in place
  (`rerankHunt`), so a new quantity needs no run. A stored target is cut to the
  `TARGET_*` limits on read (`parseTarget`): models write longer ones than a
  PATCH accepts. `POST /api/ideas` with the words, budget and notes of an idea
  that still waits for its first round answers with that idea (`waitingIdeaId`).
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
- **Lists vs research status.** `list` (wanted / bought / archived) is the
  user's side and independent of `status`; only `wanted` ideas are
  researched (`dueIdeaIds`), and refining or re-running moves an idea back to
  wanted. `PATCH /api/ideas/:id` edits text / budget / notes / list / title /
  preferences; moving to bought with `boughtPickId` stores a snapshot of that
  pick, `boughtPickId: null` = bought something else. Budget and notes reach
  every prompt (`describeIdea` in `prompts.ts`).
