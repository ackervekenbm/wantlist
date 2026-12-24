# wantlist

A single-user, **deferred shopping researcher**. You type a vague buying idea ("a good fan to
add to my indoor biking setup") and walk away. A background worker researches it (Belgium-focused,
EUR, whole-market: big players + specialists) and later you get 3–5 ranked picks with shop, ballpark
price, reason, live link. English summaries. Runs on a Raspberry Pi / OpenMediaVault at €0.

One npm package: Express + better-sqlite3 backend (`src/server/`), React +
Vite frontend (`src/client/`), research engine in `src/server/research/`,
shared types in `src/types/`.

## Verify every change

```bash
npm run build && npm test   # typecheck, lint, both builds, then vitest
```

## Always

- Create a GitHub issue before starting work; one issue, one branch, one PR.
- Never push to `main`, and merge your own PR only when the maintainer asks.
- Update the README and these docs in the same PR as the change they describe.
- Never commit plans, specs, mockups or working screenshots.
- **No API keys in the repo**, it is public. `GEMINI_API_KEY` + `SERPER_API_KEY` come only from
  the environment (compose `.env` on the Pi, or `.env`/env var in dev).

## Copyright headers

The repo is public but **all rights reserved**: there is no `LICENSE` file on
purpose. Never add a licence, open-source or otherwise, without the owner.
Every tracked `.ts`, `.tsx`, `.js`, `.mjs` and `.css` file starts with

```ts
// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// All rights reserved.
```

(a `/* … */` block in CSS, after a shebang in scripts). `npm run lint` fails on a tracked file
without it; `node scripts/check-headers.mjs --fix` adds it (files are checked once `git add`ed).

## Read before you work on

- Issues, branches, commits, PRs: [docs/agents/git-workflow.md](docs/agents/git-workflow.md)
- README, docs, plans, banner: [docs/agents/documentation.md](docs/agents/documentation.md)
- Dependencies, tests, CI, Docker image, deployment: [docs/agents/build-and-release.md](docs/agents/build-and-release.md)
- Routes, database, worker, hunt mode, lists: [src/server/AGENTS.md](src/server/AGENTS.md)
- Research engine, models, search, page reading: [src/server/research/AGENTS.md](src/server/research/AGENTS.md)
- Bill-discount partner programs: [src/server/partners/AGENTS.md](src/server/partners/AGENTS.md)
- React UI: [src/client/AGENTS.md](src/client/AGENTS.md)
