# Build and release

For dependencies, tests, CI, the Docker image and deployment.

## Installs

Installs are **script-free**: `.npmrc` sets `ignore-scripts=true`.
`better-sqlite3` ships `prebuilds/<platform>.node` (glibc + musl, amd64 +
arm64), so nothing needs compiling, but npm would otherwise run its legacy
implicit `node-gyp rebuild` on every install, which wants python3/make/g++ and
discards the shipped binary. The Dockerfile relies on this; a dependency that
genuinely needs an install script cannot be added without revisiting `.npmrc`.

## Build output

The server compiles with `tsc` (CommonJS) into `dist-server/server/` — `rootDir`
is `src/` because the server imports `src/types/` — so the entry point is
`dist-server/server/index.js` (`npm start`, the Dockerfile `CMD`).

## Tests and CI

Tests sit next to the code they test (`foo.ts` → `foo.test.ts`): server
tests run in node, client tests in jsdom (vitest `projects`). Shared test code
lives in one folder per side: `src/server/test/` (`helpers.ts`: temp
databases, fake results) and `src/client/test/` (setup, the in-memory API).
Use those rather than another local copy. The server build leaves both tests
and `src/server/test/` out. A browser end-to-end test, if one is ever added,
is the only kind that would get its own top-level folder (`e2e/`).

CI runs the
`check` job (`npm ci && npm run build && npm test`, `.github/workflows/ci.yml`)
on every PR and push to `main`. Every PR also runs the
**smoke** job (`.github/workflows/docker-build.yml`): build the image, boot it
without API keys, poll `/api/health`, and assert `/api/ideas` and the
cache headers (app shell `no-cache`, `/assets/*` immutable). On `main` the image
is then built natively per arch (amd64 + arm64 runners, no QEMU) and combined
into the multi-arch `ghcr.io/ackervekenbm/wantlist:latest` / `:<sha7>`.
A green `check` and `smoke` are required to merge. There is no other test suite.

## Dependabot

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
