# Documentation

For any change a user or contributor would notice, and for plans and the banner.

## README upkeep (mandatory)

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
The agent docs (every `AGENTS.md` and `docs/agents/`) and `docs/deploy/`
(deployment) follow the same rule.

New facts go in the topic file or the nested `AGENTS.md` they belong to; the
root `AGENTS.md` keeps only what every task needs. Aim for about 50 lines there,
but don't cut or squeeze useful rules to hit the number.

## Working docs stay out of the repo

Plans, specs, design mockups and screenshots are working documents: write them
locally (`docs/superpowers/` is git-ignored) or in the issue/PR, never commit
them. What outlives the work goes into the README, the
agent docs (`AGENTS.md` files, `docs/agents/`) or `docs/deploy/`.

## Screenshots

The README screenshots in `docs/screenshots/` come from `scripts/screenshots.mjs`, which fills an empty database with
`scripts/seed-demo.ts`.
The data is made up: never put your own in them. Run it again when a screen in them changes.
