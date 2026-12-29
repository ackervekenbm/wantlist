# Client design notes

Which ideas get researched, and how lists relate to status, is under **Lists vs
research status** in `src/server/AGENTS.md`.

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
  `<html>` and the `theme-color` metas, stored in localStorage when available;
  `index.html` sets it before the first paint).
  Screens: `HomeScreen` (capture form, with no ideas a welcome and the `StylePicker`, then **Needs you** / **With the
  researcher** / tiles for the lists, sorted by `lib/triage.ts`: `needOf`,
  `isWorking`, `quotaResetAt`, `shownTitle`, `stepOf`), `ListsScreen` (the
  three lists as tabs, with `BackLink`; `lib/filter.ts` filters lists above
  8), `SettingsScreen` (the style picker, then read-only models and keys, with `BackLink`: the chain grouped by provider with key state, dashboard links, bench state, last error and provider-reported limits; the gear in `TopBar` opens it; an **About** section from build-time constants: `__BUILD_SHA__`, `__BUILD_TIME__`, `__REPO__` from the image build's `COMMIT_SHA` / `BUILD_TIME` / `GITHUB_REPOSITORY` args ("development build" without them) and `__LICENSE__` from `package.json`'s `license`; `buildDefine` in `vite.config.mts`, shared with vitest, declared in `src/client/build.d.ts`) and `IdeaScreen`: `IdeaTitle` (rename), `StatusCard` (research step,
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
  after a 6 s undo window (flushed with `keepalive` on `pagehide`), which
  stands still while `UndoToast` is hovered or focused. Every request that
  changes something goes through `write`, so a poll that ran next to it is
  asked again. A failed action stays in the banner until it is dismissed or
  the next action; an open `Sheet` shows it too (`SheetError`). A failed first
  load is `loadError` (`LoadFailed`, with Try again). `react`
  is optimistic and rolls back on failure; `refine` and `rerun` queue a round.
  Styles: CSS tokens in `styles.css` (light default, dark from
  `prefers-color-scheme` or `data-theme="dark"`; `.sr` hides text visually). Each style from Settings is a `:root[data-style="…"]` block with
  `light-dark()` colours, listed in `lib/theme.ts`; `lib/styles.test.ts` checks their contrast. New rules use the `--*` tokens,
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
