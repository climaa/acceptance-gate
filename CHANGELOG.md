# Changelog

Every release of `acceptance-gate`, newest first. This file is the source: at each release
session the `Unreleased` section is written up, moved under its version, and the GitHub
Release body is copied from it — never written separately. The versions below were
transcribed from the GitHub Releases that existed when this file was created (2026-10-18).

## Unreleased

- The nightly strict capture no longer goes red each time a design board is exported. The console's two Shot screens photograph a tile cut from a board, and read the latest export of it, so eight baselines moved by up to 20 pixels, under what the gate allows; they now read a copy of that tile kept with the Storybook.
- Census shows what it does not ask for. A component left without a story on purpose was only missing from the gaps, with its reason in a code comment; a workspace's Gaps now has the archive button Refactor targets already had, which lists each one and why. `noStory` in `census.config.json` takes a component and its reason; the bare list still works and reads "No reason given". The visual-diff console's `SetContents` and `ConsoleContents` join their three siblings there. A page shows the button from its next measurement.
- Page tiles drawn from the stories (`scripts/pen/tiles-from-dom.mjs`) draw a census screen again: the script stopped at any font the machine lacks, and census's heading has a fallback face that names one the container does not hold.
- The differ's CLI no longer exits 0 without comparing anything in two cases: started through a symlink, which is how pnpm installs its `visual-diff` bin, or from a path with a space; and given a word every JavaScript object carries, such as `visual-diff toString`, which it took for a command. `pnpm visual-diff` and CI start the file by its own path and were not affected. The container wrapper had the first fault too.
- Census says Visual is 100 % only when it has no gap left. The figure counted stories alone, so it read 100 % beside two routes whose layout shifts; it now counts all a Visual gap can name: stories, components without one, routes, boards and each app's `metadataBase`. Each repository's trend steps down once, at its next measurement, because the earlier points keep the old count. A workspace's own Visual card reads the same count, so an app's bar is no longer full above its own gaps
- Census asks a published site for its pages again only when something changed: its commit, the measurer, or the addresses it is asked for; and once a week all the same. It read every site every night, some 37,000 requests that Vercel counts whether a cache answers them or not, against a million a month for every project together. When it does read one, a file whose address names its bytes is asked for once for all the layout-shift loads; the largest paint still asks for everything.
- Census calls the pairs of files kept out of the refactor targets "Allowed exceptions", where it said "Accepted couplings": the name says what they are to a reader who does not know what a coupling is.
- Census runs a repository's acceptance suite as its gate does, with the gate's variables and without the pages a server of an earlier build kept: trucutru's suite failed for the first and mape-tournament's for the second, and the routes of both went unmeasured.
- Census no longer asks for a story of storybook-kit's `ThemedDocsContainer`: it is addon-docs's container handed the toolbar's theme, draws nothing of its own, and cannot mount outside a docs page.
- Census keeps its layout in half a window: between 768 and 1279px its dimension tiles go two by two, the search folds to its glyph so the breadcrumb no longer runs under it, and a workspace's tables leave their names room instead of breaking them letter by letter.
- The Storybook's `Mermaid` diagram has a story, baselines and a design board, so a change to how the docs draw their diagrams is seen by visual-diff.
- Every workspace compiles with TypeScript 6.0, the version between 5.9 and 7: four apps' configs no longer set `baseUrl`, which 6.0 deprecates and 7 removes, and nothing hides the deprecations 7 will refuse.
- Census no longer asks a child for the tile of a story it shares with this repository: `designs/shared-stories.json` lists the stories drawn on the parent's boards, the boards check already left them out, and census now does too.
- Census no longer asks a child for an acceptance scenario of its Storybook when that Storybook is built on the copied storybook-kit: the scenario that checks the kit is written once, here, and a child that leaves the kit to this repository leaves the scenario to it too. A scenario no lane runs is still a gap, and the child's Storybook still counts none of its own.
- Census's Layout shift card is no longer worded from one 595-line file: what a route's largest paint says and the lines of code that may shift now each have their own, beside the card's types. The card reads the same.
- The Sandcastle probes that ask docker and git have tests of their own: a fake `docker` on `PATH` holds what the image guard asks and what its rebuild sends, and a scratch origin holds how the end-of-run receipt check fetches `main`, reads diverged notes and reads the gate's verdict.
- The token-name, index-integrity and Vitest control-vocabulary checks are tested as the commands the gate runs, each in a scratch repository: a check that read nothing, counted an untracked file or exited 0 on a finding would now turn its suite red.
- The visual-diff console's proxy has tests for which answer each path is asked for (a set, a shot, a comparison or a report), so a change that sends a path to the wrong one turns a test red; it leaves the frozen CRAP list.
- Census's frame has tests of what it does in the browser: ⌘K and the top bar's button open the search, an entry closes it and moves the page to a gap's row, the menu button folds the column or opens the drawer by the window's width, and the shell says when it has hydrated. A change that breaks any of them now fails the census suite.
- The visual-diff console's set page has tests for what it draws: a set handed to its template with its registry entry, the corpus and the filter its link names, the corpus's empty state when there is no checkout, and a 404 for any other miss. It leaves the frozen CRAP list.
- The Sandcastle PR queue no longer resolves the same CHANGELOG conflict twice: a conflicting PR waits while a sibling is about to land, for at most ten passes if that sibling does not move, so a PR whose check stays red no longer blocks the rest. Its pass cap grows with the batch, and when it is reached the queue names each PR still open and which of them a person has to land, where it used to promise a rescue that skips them or an arming a conflict never lands on.
- `pnpm census:measure --level 2` audits a repository census does not own with its tests: on the host it only starts the audit container, built on Sandcastle's image, which copies the checkout from a read-only mount, installs it behind a proxy that reaches the package registry alone, then runs its vitest suites with coverage and fallow over the merged map with no network, as a user that is not root, with every capability dropped and limits on memory, CPUs, processes and time. With no Docker it exits 2 saying so. A workspace whose runner is not vitest, an install that fails and a suite that runs too long leave Code unmeasured with the reason, never a zero. A failing suite's coverage still counts, and coverage is read whether or not the repository turns it on. The image holds only what census needs, never this checkout's ignored files. At every level, git on the host takes no lock and starts no program the audited repository's config names, and a repository too small for fallow to list a score or a hotspot is measured. Levels 3 and 4 still refuse.
- Page tiles drawn from the stories (`scripts/pen/tiles-from-dom.mjs`) now paint as the browser does in four more places: a textarea shows its value or placeholder, one line per wrapped line; an icon placed over a select is drawn on top of it, as positioned siblings now follow CSS's paint order; a select with `appearance: none` gets no second chevron; and a disabled button is faded once as one group, so its label is no longer too faint. The preview no longer draws a pill's border as an oval.
- Page tiles drawn from the stories (`scripts/pen/tiles-from-dom.mjs`) now draw eight more things as the browser does: an `outline` and a `box-shadow` ring (a spread with no offset and no blur), a rounded box its clip cuts with the corners the clip leaves, an emoji whole rather than in halves, the `…` of `text-overflow: ellipsis`, `line-through`, a lone `tabular-nums` figure where its ink starts, and a centred or right-aligned field's text where it sits. A colour whose opacity differs between the themes is drawn once per theme, where both took the light one.
- An app can tell census why it sets no `metadataBase`: `noMetadataBase` in `census.config.json` takes a deployed app's path and the reason, as `noMetadata` does for a route. An app listed there has no gap for it and no row on its Metadata card, where the only way to close the gap was to state an origin the app had decided not to state. The prompt copied for the gap says so. A config without the field measures as before.
- An issue closed by Sandcastle shows what was checked, whatever its boxes are filed under. The merger read an issue's criteria from one heading, `### Acceptance criteria`, which few issues use, so their boxes stayed open after the merge; `.sandcastle/sandcastle-list-criteria.mts` now lists every checkbox line of the body, word for word, but those in a fenced code block or under "Out of scope", and the pull request takes its checklist from that. When the same words stand under two headings and the pull request leaves one open, both stay open.
- A Sandcastle run started from an outdated checkout refuses to start: when `origin/main` holds a newer version of a file in `.sandcastle/` or `scripts/gate/`, it lists those files and the command that brings them up to date. A branch that is ahead on them still runs, `SANDCASTLE_ALLOW_STALE=1` starts an outdated one anyway, and a fetch that fails only warns.
- The coverage floors of `scripts/` and the Sandcastle orchestrator sit about two points under what their tests reach, where they had stayed at 26 % and 58 % of lines: losing the tests of one large script, such as the CRAP gate, now turns `pnpm test:sandcastle` red, where two thirds of all of them could have gone unnoticed.
- Census no longer counts the screen stories, the Storybook's docs pages and the blog's posts as unused files, nor asks to remove a story's exports: fallow is told which globs load them, so a file that really is dead is no longer one among some sixty. The figure drops at the next measurement.
- Any heavy command can wait its turn behind the machine's gates: `node scripts/gate/with-lock.mjs [--name <text>] -- <command>` takes the lock `pnpm gate` takes, runs the command and exits with its code. A `pnpm gate` or `pnpm push` inside it does not wait for itself, a gate elsewhere waits and says the name of what it waits for, and `--no-wait` exits 75 when the lock is held.
- A Sandcastle run lands the pull requests an earlier run left open, before it plans, so an issue one of them blocked is worked in the same run; they used to be skipped in every iteration. A draft, or one whose issue is on `sandcastle:hold`, is left alone. A run that ends with one of its own still open names it in the closing summary and exits 1, where it exited 0, and the queue no longer takes a fork's pull request for its own because the branch has the same name.

## v1.23.0 — every route is opened by a scenario, and what the family shares is one core

_Released 2026-12-26._

Sixty-eight PRs since [v1.22.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.22.0) (#1318 → #1392), and two stories. The first: **an app is not covered because one scenario opened it.** Census now names each route no passing scenario opens; it found eight in the blog and in census itself, and five scenarios closed them. The second is what v1.22.0 left open: a copy that nothing compares drifts. What the seven repositories of the family share is now one core, file for file, in packages, scripts and the orchestrator, and a child's gate fails when a core file is edited there.

### What earns the minor

| Layer                                                                                                                                                                                     | PRs                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Census names each route no scenario visits, read from the pages the acceptance suite opened, and says nothing of an app whose scenarios it did not record; the routes it found are opened | #1385, #1386, #1387, #1388, #1392               |
| Census reads each page's largest paint beside its layout shift, and the card becomes Web vitals; a paint past 4 s is a gap                                                                | #1374, #1375, #1377, #1379                      |
| Census says where each Next.js route takes its metadata from, and an inherited one is a gap                                                                                               | #1372, #1373, #1380                             |
| Census counts a scenario when a runner compiles it, and a scenario no lane runs is a gap                                                                                                  | #1376, #1378                                    |
| Census is easier to read: each Summary line leads to what it counts, the accepted couplings open with their reasons, and a workspace's page no longer jumps on a phone                    | #1350, #1369, #1384                             |
| Census leaves a child's copies to this repository to measure, shows them locked, and says why; coverage from a shared preset counts                                                       | #1327, #1328, #1330, #1345, #1363               |
| The design system is two packages, `packages/ui` for the family and `packages/ui-extend` for each repository; the differ is one package with one file of its own                          | #1331, #1332, #1333, #1334, #1335, #1336        |
| The scripts, the orchestrator and the pixel-perfect skill are core, and what a repository answers for itself is in a `project` file beside each                                           | #1341, #1342, #1343, #1344                      |
| Three new core packages: `packages/e2e-kit`, `packages/storybook-kit` and `packages/next-kit`; the token rules are one contract in `packages/ui`                                          | #1354, #1355, #1356, #1357, #1358, #1390, #1391 |
| One command names the child that is behind on the core, and a child's gate fails when a core file was edited there                                                                        | #1337, #1366, #1368                             |
| A push runs 25 smoke scenarios, and every scenario runs each night and before a release                                                                                                   | #1381                                           |
| The gate verifies the commit that is pushed and not the edits beside it, refuses a wrong token name and a sidecar with no size, and the boards take their colours from the sheet          | #1338, #1339, #1340, #1360, #1361, #1362        |

A reader of the sites sees little of this. The blog and census keep the dark theme on a page that is not found, where before it came dark and turned light (#1370, #1371). In census, the hotspots plot no longer confuses two files of the same name (#1329). The rest is what the family runs on.

### Fixes, tests and dependencies

- The token ledger is no longer cut short because the machine is busy: 16 variants had been traced in part in one capture (#1318).
- `semver` is patched everywhere in the lockfile, past CVE-2026-137201 (#1365). The minor and patch group moved 20 packages (#1348), `eslint-plugin-storybook` went to 11 (#1243), and the root declares the two packages its tile script imports (#1351).
- Tests for what had none: the boards check as a command (#1359), the differ's capture of one variant (#1347), the changelog page (#1364), the site icon and the changelog animation held to their tokens (#1367), the chevron (#1346) and the crop press (#1349).
- `measure.mjs` refuses and leaves unmeasured in one way each (#1382), and exports nothing imports are gone (#1352, #1353).
- A session or an agent may add a scenario its task asks for; an existing one is still never edited to make a test pass (#1389). The unreleased notes caught up in #1383.

### Seventeen manifests

There were thirteen. `packages/ui-extend`, `packages/e2e-kit`, `packages/storybook-kit` and `packages/next-kit` are new. All seventeen are at 1.23.0. `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

Twenty-six baselines joined and none left or changed: 554 → 580. They are the three new states of census's workspace page, the locked sidebar, and four states of other components. The corpus is 52,364,422 bytes against a budget raised from 47,000,000 to 53,000,000. Census has twelve screen boards, up from ten, so 38 boards are exported, up from 36.

### The index, measured rather than adjusted

Every count was measured on the release branch with nothing read from the turbo cache, on Node 22.23.4. The first column is what the index said; some lines had been corrected since v1.22.0 and were late again.

| Claim                                           | Corrected to                                                                                 |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------- |
| the orchestrator's suite 114 / 1693             | **127 / 1904**: 82 files of the orchestrator's, up from 77, and 44 of `scripts/`, up from 36 |
| 35 orchestrator modules                         | **38**                                                                                       |
| 105 acceptance scenarios (197 tests)            | **110 (207)**, 25 of them in the smoke lane                                                  |
| `apps/census` 133 / 2268                        | **143 / 2543**                                                                               |
| `apps/blog` 39 / 789 (786 passed)               | **41 / 798 (795 passed)**                                                                    |
| `apps/visual-diff-ui` 109 / 1674                | **110 / 1679**, one skipped                                                                  |
| `apps/storybook` 5 / 393                        | **5 / 401**                                                                                  |
| `apps/e2e` 5 / 121                              | **6 / 126**                                                                                  |
| `packages/ui` 31 / 468                          | **33 / 552**                                                                                 |
| `packages/ui-extend` 47 / 868                   | **47 / 865**                                                                                 |
| `packages/visual-diff` 13 / 556                 | **17 / 606**                                                                                 |
| `packages/storybook-kit` 11 / 173               | **11 / 178**                                                                                 |
| `packages/e2e-kit` 3 / 54                       | **5 / 70**                                                                                   |
| `packages/next-kit`, in no test list            | **3 / 7**                                                                                    |
| `packages/visual-diff` floors 90/86/91/91       | **96/91/96/96**                                                                              |
| CRAP frozen list, 10 entries                    | **7**, 2 of them the core's                                                                  |
| `packages/ui` with 67 components                | **25**, and 42 in `packages/ui-extend`                                                       |
| `next` 16.5.0, `three` 0.187.0, `turbo` 2.11.14 | **16.5.3**, **0.188.0**, **2.11.17**                                                         |

Unchanged and checked: `apps/manual` 30 / 318, the console's `pixel` project 1 / 6, `packages/logger` 3 / 47, `packages/manual-kit` 5 / 68, `packages/links` 1 / 10, 2 local scenarios, 87 story files and 22 docs pages.

### Known gaps

**Census still lists three gaps here.** The console's comparison page reads 0.132 against a layout shift limit of 0.1, and `Mermaid` and `ThemedDocsContainer`, in `packages/storybook-kit`, have no story.

**A visit is not a check.** A route counts as visited when a passing scenario opens it, whatever the scenario then asserts.

**The differ keeps only what axe calls a violation.** What axe leaves for a person to review, such as a contrast it cannot compute, is dropped.

**Census's Overview is tight at half a window's width.** The metric cards and the search box overlap there; it needs a drawing first.

**The metadata card reads files, not pages.** It says that a route states some metadata, never what is served.

**Carried over from v1.22.0:**

- no error has reached the tracker from production yet, and a test event per app is still to be sent;
- the tracker undercounts readers, because ad blockers stop its requests;
- census's priorities come from rules, not from use, and its layout shift and largest paint are lab figures;
- two coverage floors are stale: `scripts/` and `.sandcastle/`;
- a renamed route can close a layout shift gap by name alone;
- census's search index loads with every page, and the sidebar's drawer does not trap focus on a phone;
- Google grants no explicit licence to redistribute the «G», and `PROVENANCE.md` says so;
- the console's tour video is English only;
- whether to offer the level-1 audit is not decided (Issue #1112).

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.22.0...v1.23.0

## v1.22.0 — the logger stops sending who the visitor is, and names the copies that fall behind

_Released 2026-12-23._

Four PRs since [v1.21.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.21.0) (#1322 → #1326), and one story: **a copy that nothing compares drifts without a sound.** The colours copied by hand out of `tokens.css` now have a page that says who copies them and what goes red when one is late, and a post that says why they are checked rather than generated. The logger had been copied into the child projects and had drifted into four versions; this one is their union, and a script now names the copies that are behind. Census lists the packages every child keeps a copy of apart from a repository's own, because a gap in one of them is fixed here, never where it shows. The same release stops an error report from carrying who the visitor is.

### What earns the minor

| Layer                                                                                                                                                                                                                                         | PRs   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| No visitor data in an error report: the SDK is told to gather no IP address, cookies, headers, bodies or queries, every request is cut to its address and method, and an app can bring `beforeSend` and `beforeBreadcrumb` filters of its own | #1324 |
| `scripts/logger-sync.mjs` names each child project whose copy of `packages/logger` differs from this one                                                                                                                                      | #1324 |
| Census puts the core packages, the four every child project keeps a copy of, in a group of their own at the top of the sidebar, and marks each one's page with a `core` badge                                                                 | #1326 |

The copies had drifted into four versions of `bugsink.ts`, each holding a fix the others lacked. The adapter is now their union: errors held until the SDK loads, a reporter that never throws, filters an app can bring, and a request scrub that is always on. The scrub also drops the query from the address, which in the browser is part of the page's own URL. What still leaves is what the code itself wrote: the error's message and stack, the other arguments given to `logger.error`, and breadcrumbs.

### Docs

- **Token Flow**, a Storybook page with diagrams: who reads `tokens.css`, who copies it by hand, what goes red when a copy is late, and which copies nothing checks. The System Design overview no longer says that token values start on the boards; where a drawing and the sheet disagree, the sheet wins (#1322).
- A blog post on the same subject: the colours that are copied by hand, why they are checked and not generated, what the first run found, and the copies that are still loose (#1323).

### Thirteen manifests

All thirteen move from 1.21.0 to 1.22.0 together. `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

No baseline joined or left: 554. #1326 accepted 52 again, the sidebar's and census's screens, so the corpus goes from 45,883,391 bytes to 45,930,904, against a budget of 47,000,000. On the boards, `03-organisms-2`, nine of census's ten screen boards and `x-census-pages` were drawn again; they are still 36.

### The index, measured rather than adjusted

Every count was measured again on the release branch with the turbo cache forced off, on Node 22.23.4.

| Claim                               | Corrected to                                                     |
| ----------------------------------- | ---------------------------------------------------------------- |
| the orchestrator's suite 113 / 1684 | **114 / 1693**, of which `scripts/` now has 36 files, up from 35 |
| `packages/ui` 79 / 1302             | **79 / 1303**                                                    |
| `apps/census` 132 / 2254            | **133 / 2268**                                                   |
| `apps/blog` 39 / 782 (779 passed)   | **39 / 789 (786 passed)**                                        |
| `apps/storybook` 18 / 540           | **18 / 546**                                                     |
| `packages/logger` 3 / 38            | **3 / 47**                                                       |
| 21 docs pages in Storybook          | **22**, with Token Flow                                          |

Unchanged and checked:

- `packages/visual-diff` 12 / 551, `apps/visual-diff-ui` 109 / 1674 and its `pixel` project 1 / 6, `apps/manual` 30 / 318, `apps/e2e` 7 / 152, `packages/manual-kit` 5 / 68, `packages/links` 1 / 10;
- 105 scenarios (197 tests) and 2 local scenarios, 554 baselines, 87 story files, 36 exported boards and 10 entries in the CRAP gate's frozen list.

### Known gaps

**Two children still hold an older logger.** `logger-sync.mjs` read every child's `origin/main` on release day: trucutru differs in `analytics.ts`, `bugsink.ts` and `bugsink.test.ts`, and torn in those and `analytics.test.ts`. The other four are in sync.

**Some token copies have no check.** The site icons, the changelog animation and the palette's swatches copy colours from `tokens.css`, and nothing compares them. Token Flow lists them.

**One census test is slow under load.** In the full run, `layout-shift-local.test.ts` timed out at 20 s on _serves the app under its own name when it has no production_; census alone then passed 2254 of 2254, before #1326 joined the release.

**Carried over from v1.21.0:**

- no error has reached the tracker from production yet, and a test event per app is still to be sent;
- the tracker undercounts readers, because ad blockers stop its requests;
- the console's comparison page reads 0.132 against a layout shift limit of 0.1 on desktop;
- census's committed measurement still lists four styling screens as undrawn;
- census's priorities come from rules, not from use, and its layout shift figure is a lab worst case;
- two coverage floors are stale: `scripts/` and `.sandcastle/`;
- a renamed route can close a layout shift gap by name alone;
- census's Overview scrolls sideways at 768 px;
- census's search index loads with every page, and the sidebar's drawer does not trap focus on a phone;
- Google grants no explicit licence to redistribute the «G», and `PROVENANCE.md` says so;
- the console's tour video is English only;
- whether Vercel Web Analytics counts a `?step=n` change as a page view is unverified;
- whether to offer the level-1 audit is not decided (Issue #1112).

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.21.0...v1.22.0

## v1.21.0 — census says what to fix first, and the manual and census report their own errors

_Released 2026-12-23._

Thirty-seven PRs since [v1.20.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.20.0) (#1283 → #1320), and one story: **a count nobody can act on, and an error nobody hears about, are the same fault.** Census counted dead code and styling findings and stopped there. It now opens each count, says which piece matters first and copies the command that deals with it. The manual and census caught their readers' errors and told nobody. Each now reports to an error tracker of its own.

### What earns the minor

| Layer                                                                                                                                                                        | PRs                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Dead code by priority: a page for all of it, one per kind, and a command per piece, with `Pie`, a new `packages/ui` molecule; its tiles on the boards                        | #1305, #1307, #1308        |
| Styling findings the same way: token drift, duplicate blocks, complex selectors, `!important` and unused classes; its tiles on the boards                                    | #1309, #1311               |
| The manual and census hand their errors to Bugsink, each to a project of its own, and census gains the screen for an error in its root layout                                | #1314                      |
| Drift that stops at the gate: hooks in `packages/ui`, board colours against `tokens.css`, social card colours against their tokens, and `pr.yml` against the gate's own list | #1315, #1316, #1319, #1320 |
| Sandcastle can run an issue on the 5.6 models, and refuses a Claude Code too old for them                                                                                    | #1302                      |

fallow gives every dead piece the same severity, so census reads the source to tell them apart. **High** can break an install, a build or a run. **Medium** is code nothing uses. **Low** is code that stays and only loses its export. A file that a glob, a config or a framework probably loads is **to verify**, never to delete. Styling follows the same scale without a high: a block written three times or more, or a selector of complexity ten or more, is medium, and an `!important` that turns motion off is to verify.

Reporting the errors turned up a fault in the logger itself. The tracker's SDK is still loading while a page hydrates, so what an error boundary logged on the first render reached no reporter: on production builds of the manual and census, 8 of 20 such errors sent nothing. The logger now holds them until the SDK arrives, and all 40 thrown afterwards were sent. The blog uses the same function, so it gains the same hold. With no DSN set, an app ships no SDK at all.

### Fixes and upkeep

- **Layout shift, read right.** The first measurements of real sites (#1283, #1285) found faults in the measurer. It read the console too low, because it took a page sent in two parts for a whole one (#1284). It also filed a rewritten address under the wrong route (#1286), took a page skipped on purpose for a removed one (#1287), timed out on a prefetch the page never read (#1290), and accepted one good pass when the others had failed (#1312).
- **census no longer asks for harm.** A component and its own stylesheet are not a hidden coupling (#1301). The acceptance suite's step files are entry points, not dead code: census had asked to remove three exports that they import (#1313).
- **Capture.** The token ledger keeps only the declarations it reads, so capturing a full set no longer runs out of memory: on eight census variants the heap's peak falls from 976 MB to 63 MB, with identical ledgers (#1300). An untagged story that measures something is tested to raise no stale-tag warning (#1304).
- **The gate.** A tier that does not exist is refused, and a receipt git did not write is not announced (#1293). The timeout check reads a quoted key and refuses a shorthand one (#1296). A test's scratch remote survives a late write from git (#1303).
- **The logger** never throws on what it is handed, not even a revoked proxy (#1299).
- **Scripts, one job per module:** the gate's runner (#1292), the boards check (#1291) and the tile writer (#1289, #1294). `place-tiles.js`, `where-drawn`, `tile-diff` and the timeout scan are tested directly (#1288, #1295, #1297, #1298), and the CRAP gate's frozen list goes from 11 entries to 10.
- `tokens.css` is commented in English throughout, and says why dark has its own danger red (#1317). Census was measured again with the paths behind its new pages (#1306, #1310).
- The error tracking page no longer asks to mark `NEXT_PUBLIC_BUGSINK_DSN` as Sensitive: Vercel refuses that for a variable the browser can read.

### Thirteen manifests

All thirteen move from 1.20.0 to 1.21.0 together. `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

Thirty-six baselines joined and none left, so 518 becomes 554: census's dead code and styling screens, and `Pie`. The budget is now 47,000,000 bytes and the corpus is 45,883,391.

### The index, measured rather than adjusted

Every count was measured again on the release branch with the turbo cache forced off. 67 components and 554 baselines were brought current inside the cycle. These were still wrong:

| Claim                                   | Corrected to                                                                                                     |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| the orchestrator's suite 109 / 1574     | **113 / 1684**, of which 77 files are the orchestrator's own, 35 test `scripts/` and one the pixel-perfect skill |
| `packages/ui` 78 / 1295                 | **79 / 1302**                                                                                                    |
| `apps/blog` 38 / 780 (777 passed)       | **39 / 782 (779 passed)**                                                                                        |
| `packages/visual-diff` 12 / 547         | **12 / 551**                                                                                                     |
| `apps/storybook` 18 / 526               | **18 / 540**                                                                                                     |
| `apps/visual-diff-ui` 108 / 1668        | **109 / 1674**                                                                                                   |
| `packages/logger` 3 / 32                | **3 / 38**                                                                                                       |
| `apps/manual` 28 / 309                  | **30 / 318**                                                                                                     |
| `apps/census` 117 / 2071                | **132 / 2254**                                                                                                   |
| 84 story files                          | **87**                                                                                                           |
| 30 molecules                            | **31**, which is what the total of 67 already said                                                               |
| the CRAP gate's frozen list, 11 entries | **10 entries**                                                                                                   |
| README: thirty-four exported boards     | **thirty-six**                                                                                                   |
| README: the gate runs nine checks       | **ten**; its list left out `crap`                                                                                |

Unchanged and checked:

- `apps/e2e` 7 / 152, `packages/manual-kit` 5 / 68, `packages/links` 1 / 10, and the console's `pixel` project 1 / 6;
- 105 scenarios (197 tests) and 2 local scenarios.

### Known gaps

**No error has reached the tracker from production yet.** Both apps were proved against a local server, and production reports only from this release on. A test event per app is still to be sent.

**The tracker undercounts readers.** Ad blockers stop its requests, so its browser figures prove that an error exists, never how often it happens.

**The console's comparison page is over the line on desktop.** `/report/[id]/compare/[key]` reads 0.132 against a limit of 0.1. Why it moves is not traced yet. It is census's one open layout shift gap.

**Census's committed measurement is older than this release.** It still lists four styling screens as undrawn, and #1311 drew them. The next measurement closes them.

**Priorities come from rules, not from use.** Census reads the source and cannot see what is loaded by a name built at run time. That is why _to verify_ exists.

**The layout shift figure is a lab worst case, not field data,** and the list of code that may shift a page has false alarms.

**Two coverage floors are stale.** `scripts/` measures 89 % of statements over a floor of 26, and `.sandcastle/` 96 % over 59.

**Carried over from v1.20.0:**

- a renamed route can close a layout shift gap by name alone;
- census's Overview scrolls sideways at 768 px;
- census's search index loads with every page, and the sidebar's drawer does not trap focus on a phone;
- Google grants no explicit licence to redistribute the «G», and `PROVENANCE.md` says so;
- the console's tour video is English only;
- whether Vercel Web Analytics counts a `?step=n` change as a page view is unverified;
- whether to offer the level-1 audit is not decided (Issue #1112).

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.20.0...v1.21.0

## v1.20.0 — census measures how much a page moves while it loads

_Released 2026-12-21._

Thirty-eight PRs since [v1.19.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.19.0) (#1237 → #1280), and one story: **census can now say how much a page moves under its reader while it loads, and refuses to say it when it cannot trust its own eyes.** It opens each page of a deployed app in a real browser, through a proxy that makes the fonts, images, data and streamed HTML arrive late, and records the Cumulative Layout Shift per URL, on a phone and on desktop. Before it reads any site it reads control pages whose figure is known by arithmetic. One wrong control and there is no figure at all.

### What earns the minor

| Layer                                                                                                                                                                                      | PRs                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| The measurer: `apps/census/scripts/layout-shift.mjs` reads a published site, or builds the app and serves it locally, and proves on its control pages that it is not blind before each run | #1259, #1261               |
| What a figure comes to: per URL, over the line, worse if released, fixed and not released, removed or new; a route with an open URL is one `layout-shift` gap with a command to copy       | #1264                      |
| `pnpm census:measure` reads every served app in production, and its local build too when there is unreleased code or that cannot be known                                                  | #1265                      |
| Every app states its release and its commit in its HTML, as `app-version` and `app-commit`, which is how census learns what production runs                                                | #1258                      |
| The lines of code that may shift a page, an `<img>` without its size or a `<Suspense>` with an empty fallback, listed by file and line                                                     | #1266                      |
| The Layout shift card on an app's page, one bar per route against the 0.1 and 0.25 lines, and its bar, `ShiftBar`, a new `packages/ui` molecule; drawn on the boards first                 | #1273, #1275, #1276, #1277 |
| `acceptedCouplings`: a hidden coupling explained once, with a mandatory reason, stays out of census's refactoring targets                                                                  | #1267                      |

The first thing the measurer found was on the blog. Four images in two posts stated no size, so the text under them jumped when they arrived: 0.173 on a phone and 0.132 on desktop in one post, 0.095 and 0.072 in the other. They now state their size, and a local build reads 0 on a phone in both posts, and 0.009 and 0 on desktop (#1279). A test fails any post whose `<img>` lacks a width or a height.

### Fixes and upkeep

- **Audits of other repositories.** A repository with no Storybook can be measured at level 4 (#1256). A level-1 audit no longer calls what a framework loads by convention dead (#1271), counts a Playwright or Cypress suite as spec files for the repository instead of crediting every app with all of them (#1272), and sets generated code aside from its duplication, complexity and refactoring findings (#1274).
- **Sandcastle.** A sandbox that fails to close no longer ends the rescue or fails a finished issue (#1249, #1250). A build that times out or errors keeps its log (#1253). A `max` effort refused at start names its variables (#1255). The sandbox image runs the Node `.nvmrc` declares (#1278), and the implementer is asked for a changelog line with every change (#1280).
- **Tests where there were none.** The orchestrator's git and gh lookups, its rescue, shutdown, build step and model overrides now run in tests (#1247, #1248, #1251, #1252, #1254), as do the gate's throwaway worktree (#1244) and the pixel-perfect script's reading and printing (#1246). The CRAP gate's frozen list went from 20 entries to 11.
- **Boards.** `01-atoms`, `02-molecules` and `03-organisms` are paged, so each exports at 1× or more (#1240, #1241). The manual home, the player, the site header and the console's dashboard, report and shot tiles are redrawn to match their pages (#1237, #1238, #1239).
- A failed `--at` checkout no longer leaves its temp directory (#1245). Every `fflate` resolves to 0.8.4, past the ZIP64 unzip advisory (#1262). `extractPage`, one 635-line function, is one module per kind of paint (#1257). The narration voice's full design is written down (#1263).

### Thirteen manifests

All thirteen move from 1.19.0 to 1.20.0 together. `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

Eighteen baselines joined and none left, so 500 becomes 518: fourteen of `ShiftBar` and the four of the Layout shift screen. The budget was raised from 40,000,000 to 43,000,000 bytes to fit them (#1275), and the corpus is 42,447,850.

### The index, measured rather than adjusted

Every count was measured again on the release branch with the turbo cache forced off. 66 components, 84 story files and 518 baselines were brought current in the index inside the cycle (#1276). These were still wrong:

| Claim                                                | Corrected to                                                                                                     |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| the orchestrator's suite 95 / 1393                   | **109 / 1574**, of which 77 files are the orchestrator's own, 31 test `scripts/` and one the pixel-perfect skill |
| `packages/ui` 77 / 1280                              | **78 / 1295**                                                                                                    |
| `apps/blog` 37 / 775 (772 passed)                    | **38 / 780 (777 passed)**                                                                                        |
| `apps/storybook` 18 / 502                            | **18 / 526**                                                                                                     |
| `apps/visual-diff-ui` 107 / 1646                     | **108 / 1668**                                                                                                   |
| `apps/manual` 27 / 304                               | **28 / 309**                                                                                                     |
| `apps/census` 93 / 1436                              | **117 / 2071**                                                                                                   |
| the CRAP gate's frozen list, 20 entries              | **11 entries**                                                                                                   |
| "the twelve manifests" in the line on `RELEASING.md` | **thirteen**                                                                                                     |
| README: 65 components                                | **66 components**                                                                                                |
| README: twenty-eight exported boards                 | **thirty-four**                                                                                                  |

Unchanged and checked:

- `packages/visual-diff` 12 / 547, and the console's `pixel` project 1 / 6;
- `apps/e2e` 7 / 152;
- `packages/manual-kit` 5 / 68, `packages/logger` 3 / 32 and `packages/links` 1 / 10;
- 105 scenarios (197 tests) and 2 local scenarios.

### Known gaps

**The figure is a lab worst case, not field data.** Every response is made late on purpose, in a fixed order. It says how far a page can move, never how far it moved for a reader.

**The console's comparison page is over the line on desktop.** `/report/[id]/compare/[key]` reads 0.132 against a limit of 0.1, and 0.072 on a phone; read again in production on 21 December 2026, the same in all three passes. The element that moves is the comparison dialog's surface. Why it moves is not traced yet.

**No committed measurement holds a layout shift yet.** The first one is taken after this release, because production has to run it before census can read which commit it serves. Until then no page of the public census shows the card.

**The list of code that may shift a page has false alarms.** It reads the source and does not see a size given by CSS. A row is a risk to check: it opens no gap.

**A renamed route can close a gap by name alone.** If a route changes its name and its open URL is not measured in that same run, the old gap is logged as closed. The URL itself stays recorded as not confirmed.

**Census's Overview scrolls sideways at 768 px.** Its tiles do not fit at that width, with or without the new card.

**The corpus is 552 kB under its budget.** A few more screens will need it raised again.

**Two coverage floors are stale.** `scripts/` measures 85 % of statements over a floor of 26, and `.sandcastle/` 96 % over 59.

**Google grants no explicit licence to redistribute the «G».** `PROVENANCE.md` still records the source and states that MIT does not cover the file.

**The console's tour video is English only.** No Spanish narration has been recorded.

**Still unverified:** whether Vercel Web Analytics counts a `?step=n` change as a page view.

**Carried over from v1.16.0:**

- census's search index still loads with every page;
- the sidebar's drawer still does not trap focus on a phone;
- the level-1 audit has been piloted on one public repository; whether to offer it is not decided yet (Issue #1112).

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.19.0...v1.20.0

## v1.19.0 — the design system learns to sign in: GoogleSignInButton and AuthFrame

_Released 2026-12-16._

Five PRs since [v1.18.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.18.0) (#1231 → #1236), and one story: **`packages/ui` now holds a sign-in screen's parts.** A child project's sign-in screen was built from its own components. Its Google button and its frame now live in the parent as a `GoogleSignInButton` atom and an `AuthFrame` molecule. Both were drawn on the boards first, and the button follows Google's sign-in branding rules: the official «G», self-hosted with its provenance written down. The manual also gains the tests that prove its tour player's controls are wired and its `[slug]` route's pages are listed.

### What earns the minor

| Layer                                                                                                                                                                                                                                                                                       | PRs   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `GoogleSignInButton`, a new `packages/ui` atom: Google's Neutral theme in both themes, the official «G» inlined from a committed SVG with a `PROVENANCE.md`, Google Sans 500 self-hosted, one of Google's three calls to action as its label, and a `loading` state that never dims the «G» | #1232 |
| `AuthFrame`, a new `packages/ui` molecule: a kicker, a heading, a lede, an optional `danger` (`role="alert"`) or `info` (`role="status"`) notice, the actions and a note, rendered as `main` unless `as` says otherwise                                                                     | #1232 |
| The two components drawn ahead of their stories, with four tiles on `01-atoms` and six on `02-molecules`, and Google's fixed colours and font added to `00-foundations`                                                                                                                     | #1231 |

The README now says the «G» is Google's brand feature, used under Google's sign-in branding guidelines. The repository's MIT licence does not cover it.

### Fixes and upkeep

- `StartTour`'s wiring is proven by nine cases: each Player control, focus leaving the player and the reduced-motion listener. It moves from 86.2 % statements to 100 % (#1233).
- The manual's `[slug]` route is proven to prerender every page it lists and to answer an unknown slug with its miss (#1234).
- `/start`'s tiles on `05-screens-manual-1` are redrawn from the page, each step with its own still (#1236).

### Thirteen manifests

All thirteen move from 1.18.0 to 1.19.0 together. `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

Ten baselines joined and none left, so 490 becomes 500: `GoogleSignInButton` Default and Loading, and `AuthFrame` Danger, Info and None, desktop, in both themes. The console's sample shot was re-accepted in its four variants. The corpus is 39,796,357 bytes of the 40,000,000 budget.

### The index, measured rather than adjusted

Every count was measured again on the release branch with the turbo cache forced off. 500 baselines was brought current inside the cycle (#1232). These were still wrong:

| Claim                                   | Corrected to                                |
| --------------------------------------- | ------------------------------------------- |
| 63 components (23 atoms · 28 molecules) | **65 components (24 atoms · 29 molecules)** |
| 81 story files                          | **83 story files**                          |
| `packages/ui` 75 / 1243                 | **77 / 1280**                               |
| `apps/manual` 26 / 292                  | **27 / 304**                                |

Unchanged and checked:

- the orchestrator, 95 / 1393;
- `apps/blog` 37 / 775 (772 passed), `apps/storybook` 18 / 502 and `packages/visual-diff` 12 / 547;
- `apps/visual-diff-ui` 107 / 1646, and its `pixel` project 1 / 6;
- `apps/census` 93 / 1436 and `apps/e2e` 7 / 152;
- `packages/manual-kit` 5 / 68, `packages/logger` 3 / 32 and `packages/links` 1 / 10;
- 105 scenarios (197 tests) and 2 local scenarios.

### Known gaps

**The corpus is 204 kB under its budget.** The next baselines to join will need the budget raised first.

**No app uses the two components yet.** The child project's sign-in screen moves to them in its own repository, after this tag.

**Google grants no explicit licence to redistribute the «G».** Google's guidelines cover displaying the pre-approved asset as a sign-in button. They say nothing about a copy in a public repository. `PROVENANCE.md` records the source and states that MIT does not cover the file.

**Google states only the button's default state.** Hover and press add an 8 % and a 12 % layer of the label colour. These are the repository's choice, not Google's.

**The video is English only.** No Spanish narration has been recorded for the console's tour.

**The narration voice lives only in a local VoiceStudio.** Until Issues #1223 to #1225 land, its design is not written down, its reference audio has no backup, and its profile is unlocked.

**Three tier boards still export under 1×:** `01-atoms`, `02-molecules` and `03-organisms`. `boards:check` is green.

**Still unverified:** whether Vercel Web Analytics counts a `?step=n` change as a page view.

**Carried over from v1.16.0:**

- census's search index still loads with every page;
- the sidebar's drawer still does not trap focus on a phone;
- a hidden coupling explained once still shows among the refactoring targets (Issue #1133);
- the level-1 audit has not been piloted on a public repository (Issue #1112);
- the `scripts/` coverage floor is stale at 26/25/39/26.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.18.0...v1.19.0

## v1.18.0 — the tour plays where it is offered, and the blog says what building it taught

_Released 2026-12-15._

Two PRs since [v1.17.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.17.0) (#1228, #1229), and one story: **the console's tour now plays on the page that offers it.** `/start` shows the narrated video beside the lead and Play, in place of a link that named it, and asks nothing of YouTube until a reader presses it. The blog adds a post on where the tour's checks stopped while it was built.

### What earns the minor

| Layer                                                                                                                                                                                                          | PRs   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `VideoFacade`, a new `packages/ui` molecule: a committed frame of a video under a play button, a link to the video until a plain press swaps in the cookieless player with captions on and moves focus into it | #1228 |
| `/start` shows the tour's narrated export beside the lead and Play: under Play on a phone, beside the lead from 1280 px                                                                                        | #1228 |
| _The tour was tested, and its words were still wrong_: a post on what the scenarios, the measured boxes and the reading clock did not catch                                                                    | #1229 |

Nothing is fetched from YouTube before a press, so the screen capture photographs the same image every time. The `VideoFacade` tile on `02-molecules` and the `/start` tiles on `05-screens-manual-1` were drawn first.

### Thirteen manifests

All thirteen move from 1.17.0 to 1.18.0 together. `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

Two baselines joined and none left, so 488 becomes 490: `VideoFacade`, desktop, in both themes. The manual's `/start` screen was re-accepted in its four variants. The corpus is 39,617,275 bytes of the 40,000,000 budget.

### The index, measured rather than adjusted

Each workspace the cycle touched was measured again on the release branch. 490 baselines, 63 components and 81 story files were brought current inside the cycle (#1228). These were still wrong:

| Claim                             | Corrected to              |
| --------------------------------- | ------------------------- |
| `packages/ui` 74 / 1232           | **75 / 1243**             |
| `apps/blog` 37 / 768 (765 passed) | **37 / 775 (772 passed)** |
| `apps/storybook` 18 / 500         | **18 / 502**              |
| `apps/manual` 26 / 290            | **26 / 292**              |

Unchanged and checked: `packages/visual-diff` 12 / 547, and 105 scenarios (197 tests). The workspaces the cycle did not touch keep v1.17.0's measured counts.

### Known gaps

**The corpus is 383 kB under its budget.** The next baselines to join will need the budget raised first.

**The video is English only.** `manual:export` takes `--locale es`, but no Spanish narration has been recorded for the console's tour.

**The narration voice lives only in a local VoiceStudio.** Until Issues #1223 to #1225 land, its design is not written down, its reference audio has no backup, and its profile is unlocked.

**Three tier boards still export under 1×:** `01-atoms`, `02-molecules` and `03-organisms`. `boards:check` is green.

**Still unverified:** whether Vercel Web Analytics counts a `?step=n` change as a page view.

**Carried over from v1.16.0:**

- census's search index still loads with every page;
- the sidebar's drawer still does not trap focus on a phone;
- a hidden coupling explained once still shows among the refactoring targets (Issue #1133);
- the level-1 audit has not been piloted on a public repository (Issue #1112);
- the `scripts/` coverage floor is stale at 26/25/39/26.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.17.0...v1.18.0

## v1.17.0 — the tour leaves the page as a narrated video, and every app gets its icon

_Released 2026-12-15._

Sixteen PRs since [v1.16.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.16.0) (#1204 → #1222), telling one story: **the console's tour now exists outside the manual.** `pnpm manual:export` turns the tour's playback into an mp4 with captions, using the same stills and the narration recorded for them, and paced by that voice. `/start` links the result on YouTube beside Play. Every app also stops showing the browser's default icon: the gate mark was drawn on a board first, then shipped to the blog, the manual, census and the console.

### What earns the minor

| Layer                                                                                                                                                                             | PRs          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| The export: `pnpm manual:export` writes a tour's playback as an mp4 with WebVTT captions, paced by its narration, and refuses a clip whose words changed since they were recorded | #1212, #1214 |
| `/start` links the tour's narrated export on YouTube beside Play                                                                                                                  | #1215, #1222 |
| `Player` gains a silent variant, no sound control for a tour with no voice, which the manual's playback uses                                                                      | #1216        |
| Every app serves an icon, the gate mark from the new `x-favicons` board: an SVG following the system's scheme, a `favicon.ico` and an `apple-icon.png`                            | #1221        |
| `visual-diff:unmeasured`, a story tag for a story that draws but holds nothing the token ledger measures                                                                          | #1205        |

### The tour, corrected

The docs lane learned three rules:

- it switches the theme through the toggle, from a light load;
- it shows a callout taller than its scrolling box by its corner;
- it cuts a box to what its container shows.

The first tour's stills were retaken to follow them (#1209, #1211, #1213). Two further fixes:

- Step 2's lede now matches its still: the start button stays off in a sample, and the third callout marks that button (#1220).
- A callout's circle stays whole on a still's edge (#1207).

The fixture stills in `StillFigure`, `TourCard`, `TourStep` and `Player` had photographed an empty frame. They now draw the console (#1218, #1219).

### Fixes and upkeep

- The differ's light-against-dark spacing check pairs each dark screenshot with the light one of the same locale (#1204).
- `TheManual` describes the export, the silent player and the stills lane's rules (#1217).

### Thirteen manifests

All thirteen move from 1.16.0 to 1.17.0 together. `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

Four baselines joined and none left, so 484 becomes 488: `Player`'s silent variant, desktop and mobile, in both themes. 22 were re-accepted:

- the manual's `/start` screen, twice;
- `StillFigure`, `TourCard`, `TourStep` and `Player`, with their stills drawn.

The budget rises from 38,000,000 to 40,000,000 bytes (#1219), and the corpus is 39,418,487.

### The index, measured rather than adjusted

Every count was measured again on the release branch with the turbo cache forced off. 488 baselines was brought current inside the cycle (#1219). These were still wrong:

| Claim                           | Corrected to  |
| ------------------------------- | ------------- |
| `packages/ui` 74 / 1229         | **74 / 1232** |
| `packages/visual-diff` 12 / 539 | **12 / 547**  |
| `apps/storybook` 18 / 497       | **18 / 500**  |
| `apps/manual` 25 / 258          | **26 / 290**  |
| `apps/e2e` 7 / 140              | **7 / 152**   |

Unchanged and checked:

- the orchestrator, 95 / 1393;
- `apps/blog` 37 / 768 (765 passed);
- `apps/visual-diff-ui` 107 / 1646, and its `pixel` project 1 / 6;
- `apps/census` 93 / 1436;
- `packages/manual-kit` 5 / 68, `packages/logger` 3 / 32 and `packages/links` 1 / 10;
- 105 scenarios (197 tests) and 2 local scenarios;
- 62 components, 80 story files and twenty-eight exported boards.

### Known gaps

**The video is English only.** `manual:export` takes `--locale es`, but no Spanish narration has been recorded for the console's tour.

**The narration voice lives only in a local VoiceStudio.** Until Issues #1223 to #1225 land, its design is not written down, its reference audio has no backup, and its profile is unlocked.

**`/start`'s tile is stale** on `05-screens-manual-1`. It was redrawn before step 2 and the stills changed, and the redraw is tracked outside this repository.

**Three tier boards still export under 1×:** `01-atoms`, `02-molecules` and `03-organisms`. `boards:check` is green.

**Still unverified:** whether Vercel Web Analytics counts a `?step=n` change as a page view.

**Carried over from v1.16.0:**

- census's search index still loads with every page;
- the sidebar's drawer still does not trap focus on a phone;
- a hidden coupling explained once still shows among the refactoring targets (Issue #1133);
- the level-1 audit has not been piloted on a public repository (Issue #1112);
- the `scripts/` coverage floor is stale at 26/25/39/26.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.16.0...v1.17.0

## v1.16.0 — the manual gains tours: each step a still with numbered callouts, read or played

_Released 2026-12-13._

Thirty-three PRs since [v1.15.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.15.0) (#1139 → #1200), telling one story: **the manual no longer opens on a list of scenarios. It opens on a tour.** `/` is a cover offering one five-step tour of the console. `/start` reads each tour step as a still of the console with numbered callouts, standing on the acceptance scenario that checks what it shows at merge, and plays it on a press, one callout at a time, with the step in the address. Under it, what a manual decides for any product moved into its own package, `@gate/manual-kit`, and eleven components joined `packages/ui` to draw it, each drawn on its board before its code.

### What earns the minor

| Layer                                                                                                                                                                                                                                        | PRs                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| The cover and the tour read: `/` offers one tour card above the reference pages, and `/start` reads the console tour's five steps, each a still with numbered callouts and the scenario that checks it                                       | #1180, #1188, #1190, #1191                                                  |
| Playback: `/start` plays the tour on a press, one callout at a time, captions on and no sound, pausable and scrubbable, with `?step=n` in the address and reduced motion respected                                                           | #1193, #1195                                                                |
| `@gate/manual-kit`: the Gherkin parse, the tour's shapes and their six refusals, a DataTable rendered as a table in its step, and the stills manifest's checks, pure functions that read no file                                             | #1171, #1173, #1177, #1178, #1182                                           |
| A person's commands, outside the gate: `pnpm manual:stills` takes each tour step's still through the `docs` lane, and `pnpm manual:narrate` asks a local VoiceStudio for one clip per step, kept outside the repository                      | #1183, #1190, #1192                                                         |
| `packages/ui` draws the tour: `CalloutMarker` and `Scrubber` atoms; `StillFigure`, `CalloutList`, `TourCard`, `Caption`, `Transcript` and `RoleChoiceCard` molecules, and `StepList` marking a step range; `TourStep` and `Player` organisms | #1172, #1174, #1176, #1179, #1181, #1184, #1185, #1186, #1187, #1189, #1193 |
| `census:measure --root` on a checkout with no `census.config.json` discovers the config from its tracked files and lays each stated field over it whole                                                                                      | #1139                                                                       |

Every one of those components was drawn first: the tours' boards, `x-manual-pages` among them, merged before any of their code (#1142). `CONTEXT.md` gained the words the tours use, product, tour, tour step, still, callout, playback, narration and export, before the code named anything with them (#1169).

### The tour, checked

The acceptance suite gains eight scenarios: the tour read in both themes, played end to end, driven by the keyboard and kept still under reduced motion (#1196). `/start` passes axe as served, read and played, light and dark (#1195, #1200). The manual's proxy lists full routes, and five addresses are pinned to answer 200 (#1170).

### Fixes and upkeep

`/start`'s screen story shows each step its own still, and the `Player`'s baselines are accepted (#1197). The manual's docs, `TheManual`, the README and `PROJECT_INDEX.md` describe the tours as shipped (#1199). The routing table in `AGENTS.md` becomes a list, so Prettier stops padding it (#1198).

### Thirteen manifests

`packages/manual-kit` is the thirteenth. All thirteen move from 1.15.0 to 1.16.0 together. `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

36 baselines joined and none left, so 448 becomes 484: the new atoms, molecules and organisms in both themes, and `TourStep` and `Player` on the phone as well. 16 were re-accepted: the manual's cover and `/start`, and the console's shot view. The budget rises from 36,000,000 to 38,000,000 bytes (#1194), and the corpus is 36,416,767.

### The index, measured rather than adjusted

Every count was measured again on the release branch with the turbo cache forced off. Most moved inside the cycle and were brought current by #1199; these were still wrong, or moved since:

| Claim                                     | Corrected to                                      |
| ----------------------------------------- | ------------------------------------------------- |
| `apps/visual-diff-ui` 107 / 1644          | **107 / 1646**                                    |
| `apps/manual` 25 / 256                    | **25 / 258**                                      |
| `apps/e2e` 6 / 106                        | **7 / 140** (the `docs` lane's stills are tested) |
| `apps/census` 92 / 1407                   | **93 / 1436**                                     |
| The README's twenty-seven exported boards | **twenty-eight** (`x-manual-pages`)               |

Against v1.15.0's index, the whole move: `packages/ui` 63 / 1074 → 74 / 1229 and 48 components → 62 (23 atoms, 27 molecules, 10 organisms, 2 templates); `apps/storybook` 18 / 494 → 18 / 497 and 70 story files → 80; `apps/manual` 17 / 153 → 25 / 258; 97 scenarios (182 tests) → 105 (197); 448 baselines → 484; and `packages/manual-kit` is new at 5 / 68, with a floor of 98/95/98/98.

Unchanged and checked: the orchestrator 95 / 1393 in 35 modules, `apps/blog` 37 / 768 (765 passed), `packages/visual-diff` 12 / 539, `packages/logger` 3 / 32, `packages/links` 1 / 10, the console's `pixel` project 1 / 6 and 2 local scenarios.

### Known gaps

**v1.15.0 was tagged but never shipped or published.** `production` stayed on v1.14.0 and no GitHub Release was made, so this release ships both, and v1.15.0's entry is published beside it.

**The tour cannot be exported yet.** `pnpm manual:export` (Issue #1168) waits on the agent that uploads to YouTube being named. Whether Vercel Web Analytics counts a `?step=n` change as a page view is unverified.

**Three tier boards export under 1×**: `01-atoms`, `02-molecules` and `03-organisms`, which the new tiles pushed further down. `boards:check` is green; paging them is its own item.

**Carried over from v1.15.0**: census's search index still loads with every page; the sidebar's drawer still does not trap focus on a phone; a hidden coupling explained once still shows among the refactoring targets (Issue #1133); the level-1 audit has not been piloted on a public repository (Issue #1112); and the `scripts/` coverage floor is stale at 26/25/39/26.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.15.0...v1.16.0

## v1.15.0 — census hands every file's gap to an agent as a prompt, and measures Python beside JS and TS

_Released 2026-12-11._

Fifty-two PRs since [v1.14.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.14.0) (#1084 → #1140), telling one story: **census no longer stops at naming a gap: it hands over the command that closes it.** Each file's Coverage, Maintainability and CRAP pill copies the SuperClaude command for that file, and each refactor target copies a prompt that keeps the file it is coupled to. Census also reads a repository that is not JavaScript: discovery finds Python workspaces, and a level-1 measure runs radon, complexipy and vulture over them. Beside it, a run of tests reached the branches the blog, Storybook and e2e suites had skipped, and two coverage floors moved up to what their suites measure.

### What earns the minor

| Layer                                                                                                                                                                                                                      | PRs                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| A gap hands over its command: a file's Coverage pill copies `/sc:test`, its Maintainability pill `/sc:analyze`, its CRAP pill `/sc:improve`, and each refactor target a SuperClaude prompt naming both files of a coupling | #1105, #1106, #1108, #1109, #1122, #1124 |
| Python: `census:discover` finds Python workspaces beside JS and TS, and `census:measure --level 1` scores their Health with radon, complexipy and vulture through `uvx`, without a score where none applies                | #1131, #1132                             |
| Shot links that land: a tile distance opens its shot in a new tab, a local census opens its local console, and a link followed from another device reaches the console rather than that device's `localhost`               | #1087, #1088, #1090, #1115               |
| `pnpm boards:sync` copies `00-foundations.pen`'s variables and themes into every board, so a variable change is one command instead of twenty-five edits                                                                   | #1091, #1092                             |
| A child's census draws its charts in the child's accent rather than the parent's palette                                                                                                                                   | #1107                                    |

### Tests that reach what was skipped

`blog-paging.test.tsx` runs again: the workspace's include glob matched `.test.ts` only (#1136). The blog's post page, changelog page, `ChangelogSyncButton`, `useGiscusThreads`, `LottieBlock` and `MermaidDiagram` are now exercised for real (#1117, #1118, #1120, #1121, #1134, #1135). The visual-diff seed's logic can be imported, so `@gate/e2e` measures it, and its floor rises from 2/3/4/2 to 92/90/95/92 (#1137). Storybook's `viteFinal` resolver and its locale, link-preview and token readers are covered, and its floor rises from 70/58/64/73 to 97/93/98/98 (#1138, #1140). `OutGlyph`, `pngSize` and `list-markers` are pinned (#1093, #1094, #1116), and `list-markers` now counts CSS counters the way CSS scopes them (#1095). The acceptance suite gains three scenarios: a workspace's farthest tile opens on census's own console (#1088), the manual's tour names a real scenario and links into the console (#1098), and a Storybook address chooses its theme (#1102).

### Census fixes

A story with a tile-mismatch gap no longer counts Visual complete (#1089). The manual's feature is mapped, and census's test hashes the features it reads (#1100). The redirects take the dimensions and categories from the measurement instead of spelling them by hand (#1130). The stylesheet is split into ordered sections behind a manifest (#1129), and `HomeScreen` drops two exports nothing imports (#1123).

### Design

The console's `comparison--sample`, `report--changed` and `set--sample` tiles draw what their stories render (#1096, #1097, #1099). The dark `ThemeToggle` tile draws the toggle pressed (#1086), and the `Dialog` tiles hug their content like the sheet they draw (#1113).

### Fixes and upkeep

The blog reads post front matter with `yaml` instead of `gray-matter`, whose `eval` of a `---js` fence has no fixed release (#1085). The test tasks hash the files they read outside their workspace, so a change there no longer comes back green from cache (#1101). Every `minimatch` 11 resolves to 11.0.10 (#1084) and fifteen minor and patch updates land (#1103). The `agent-upgrade` block `next dev` writes is committed (#1114), the release-comments attribute is named once (#1119), and the e2e workspace stops exporting six names nothing imports and a capture image pin nothing reads (#1125–#1128).

### Twelve manifests

All twelve move from 1.14.0 to 1.15.0 together. `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

2 baselines joined and none left, so 446 becomes 448: the ghost small `IconButton` that opens a new tab, light and dark. 32 were re-accepted, census's home screens with the refactor targets' copy button among them. The corpus is 33,016,571 bytes against a budget of 36,000,000.

### The index, measured rather than adjusted

Every count was measured again on the release branch with the turbo cache forced off. These had moved:

| Claim                                                             | Corrected to                        |
| ----------------------------------------------------------------- | ----------------------------------- |
| The orchestrator's 93 / 1348                                      | **95 / 1393**                       |
| `packages/ui` 62 / 1070                                           | **63 / 1074**                       |
| `apps/blog` 31 / 651 (648 passed)                                 | **37 / 768 (765 passed)**           |
| `packages/visual-diff` 12 / 536                                   | **12 / 539**                        |
| `apps/storybook` 16 / 467                                         | **18 / 494**                        |
| `apps/census` 84 / 1246                                           | **92 / 1407**                       |
| `apps/e2e` 4 / 53                                                 | **6 / 106**                         |
| 94 scenarios (176 tests)                                          | **97 scenarios (182 tests)**        |
| Coverage floors: `apps/e2e` 2/3/4/2, `apps/storybook` 70/58/64/73 | **92/90/95/92** and **97/93/98/98** |

These were already wrong at v1.14.0 and are corrected now: the orchestrator has 35 modules, not 33; Storybook reads 70 story files, not 64; the CRAP gate's frozen list holds 20 entries, not 28; census's screens are drawn on seven boards, not four, and the blog's and the manual's boards were not listed; the README counted eighteen exported boards where there are twenty-seven; and the pins read `@ai-hero/sandcastle` 0.19.0, `next` ^16.5.0 and `turbo` ^2.11.14.

Unchanged and checked: `packages/logger` 3 / 32, `apps/manual` 17 / 153, `packages/links` 1 / 10, `apps/visual-diff-ui` 107 / 1644, the console's `pixel` project 1 / 6 and 2 local scenarios. The baseline count, 448, was already right: `index-integrity` holds it to the tree.

### Known gaps

**Census's search index still loads with every page**, about 210 KB raw, needed only when search opens.

**The sidebar's drawer still does not trap focus on a phone.** Tab leaves it for the top bar behind the scrim.

**A hidden coupling explained once still shows among the refactoring targets** (Issue #1133), and the level-1 audit has not yet been piloted on a public repository (Issue #1112). `x-census-pages` has not been redrawn for the new Overview.

**The `scripts/` coverage floor is stale**: 26/25/39/26 against about 77 % measured, so it would let two thirds of that coverage go before the gate went red.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.14.0...v1.15.0

## v1.14.0 — census measures how far each screenshot sits from its tile, and each app counts its own screen states

_Released 2026-12-07._

Forty-four PRs since [v1.13.1](https://github.com/climaa/acceptance-gate/releases/tag/v1.13.1) (#1034 → #1082), telling one story: **census now reads a repository one app at a time.** A screenshot is measured against the tile drawn for it, so a shot that shows the wrong screen no longer passes for a small diff. Screen states are read by each framework's own rules and counted on the page of the app that owns them. The Overview leads with its gaps, and a workspace's sidebar row lists its page's sections and names census's release. Beside the code, every blog and manual screen now has its tile.

### What earns the minor

| Layer                                                                                                                                                                                                                                                        | PRs                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| Tile distance: `@gate/visual-diff/tile` measures how far each variant's screenshot sits from its tile, 0 % when the two put ink in the same places and 100 % when they share none, and census records it per variant and says so on the Overview             | #1057, #1058                     |
| Screen states per framework and per app: one collector each for the Next.js App and Pages Routers, Expo Router and a single-page app, each card with its `FrameworkMark`, counted on the app's own page and never summed on the home                         | #1068, #1069, #1070, #1071       |
| The Overview leads with its gaps: Metrics counts them per dimension and each dimension's page lists them; coverage sits beside the gaps, without the mixed pyramid; Styling health sits beside Dead code; the Notes and caveats card is gone from every page | #1054, #1056, #1072–#1074, #1076 |
| `Pair`, two components side by side from 1280 px, and `Card` as a `Surface` that takes a tone and a padding; census pairs its cards with them                                                                                                                | #1065, #1066, #1067              |
| Census's sidebar: the toggle moves into the top bar, the foot names census's release and links to its changelog entry, and the current workspace's row lists its page's sections                                                                             | #1055, #1078, #1079              |

### Gaps that were not gaps

Census stopped asking for a story where none can be drawn: a component that draws no pixels, such as `SiteAnalytics` (#1043), the WebGL `Scene` (#1046) and the console's data readers (#1050). `FilteredFrame`, the frame at the reader's address, is covered, and the screen stories draw through it (#1045, #1047).

### Design

Every blog screen has its tile, on two blog screens boards: Changelog, Home, Index in its first and later pages, not-found, Post and Tag (#1036–#1041, #1053). `MermaidDiagram` has a story in both its states (#1044). The manual's Index, Start and Console screens are drawn on two manual screens boards (#1051, #1052). The visual-diff console's shot view is drawn as a modal over the set page and as an expanded page (#1048, #1049). A pasted tile lands only on the board it was drawn for (#1064).

### Fixes and upkeep

The browser revalidates a design board on every open, so a re-export is seen at once (#1042). The 2026-12-07 ledger warnings are cleared at their causes: census screens are traced whole and the closed mobile drawer is declared absent (#1075). The TopBar story no longer points `aria-controls` at a sidebar it does not render (#1077). A `--tracking-tight` design token replaces three hand-set `-0.02em` (#1035), and the About and Changelog titles are set through the `Text` atom (#1034). One `SectionHeading` draws every section title a jump lands on (#1081), the inventory test reads the heading the page draws (#1080), and the frame's client components no longer receive the overview (#1082).

### Twelve manifests

All twelve move from 1.13.1 to 1.14.0 together. `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

46 baselines joined and none left, so 400 becomes 446; 44 were re-accepted. The corpus is 32,979,943 bytes against a budget of 36,000,000.

### The index, measured rather than adjusted

Every count was measured again on the release branch with the turbo cache forced off. These had moved:

| Claim                             | Corrected to              |
| --------------------------------- | ------------------------- |
| The orchestrator's 93 / 1338      | **93 / 1348**             |
| `packages/ui` 59 / 1021           | **62 / 1070**             |
| `apps/blog` 31 / 646 (643 passed) | **31 / 651 (648 passed)** |
| `packages/visual-diff` 11 / 519   | **12 / 536**              |
| `apps/storybook` 15 / 439         | **16 / 467**              |
| `apps/visual-diff-ui` 107 / 1632  | **107 / 1644**            |
| `apps/census` 75 / 1154           | **84 / 1246**             |

Unchanged and checked: `packages/logger` 3 / 32, `apps/manual` 17 / 153, `packages/links` 1 / 10, `apps/e2e` 4 / 53, the console's `pixel` project 1 / 6, 94 scenarios (176 tests) and 2 local scenarios. The baseline count, 446, was already right: `index-integrity` holds it to the tree.

### Known gaps

**Census's search index loads with every page.** It is about 210 KB raw, most of what the frame sends, and is needed only when search opens.

**The sidebar's drawer does not trap focus on a phone.** Tab leaves it for the top bar behind the scrim. This predates the cycle.

**Four console tiles are still owed** (Issues #1060–#1063): the open comparison, the changed report's and the sample set's screenshots, and the dark `ThemeToggle` pressed. `x-census-pages` has not been redrawn for the new Overview.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.13.1...v1.14.0

## v1.13.1 — census audits a repository that is one package

_Released 2026-12-05._

Two PRs since [v1.13.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.13.0) (#1031, #1032). v1.13.0's audit could not measure most of the repositories it was built for: every repository without workspaces stopped at fallow, and the counts filed under its one workspace read zero. This patch is what the GitHub Action that runs level 1 in a caller's own repository pins.

### What earns the patch

| Layer                                                                                                                                                                                                                                                                                                                                                        | PRs   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| An audit of a repository with no workspaces asks fallow for the directory grouping alone, which fallow does not refuse; the root workspace takes the repository's own score; one prefix test, `holds`, knows that the root workspace `.` holds every path, so its Health counts are no longer zero; a fallow report with no refactoring target reads as none | #1031 |

### Design

The blog's About screen has its tile, on a first blog screens board, `05-screens-blog-1`, which the console opens (#1032).

### Twelve manifests

All twelve move from 1.13.0 to 1.13.1 together. `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The index, measured rather than adjusted

| Claim                            | Corrected to                                                             |
| -------------------------------- | ------------------------------------------------------------------------ |
| `apps/census` 74 / 1143          | **75 / 1154**                                                            |
| `apps/visual-diff-ui` 107 / 1630 | **107 / 1632**: #1032 added a board, which its board-list tests run over |

Every other count is unchanged: outside `apps/census`, only the console's board list moved, by one board. The corpus stays at 400 baselines.

### Known gaps

**v1.13.0 listed a gap that was not one.** Its unresponsive console buttons on a phone were the phone reaching the console over a VPN address the development server did not allow, so the page never loaded its JavaScript: links worked, buttons did not. The script that starts the consoles, outside this repository, now allows that address. Nothing was filed.

**An audit still runs at level 1 only.** Levels 2 to 4 refuse until the audit container exists.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.13.0...v1.13.1

## v1.13.0 — one console serves every repository, and census audits one it does not own

_Released 2026-12-05._

Fifty-two PRs since [v1.12.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.12.0) (#960 → #1029), telling two stories. **The parent now serves the visual-diff console for every repository it measures**: one console, run from this repository's worktree, opens a child's sets with that child's own differ, boards and look, so the children can stop carrying a drifting copy of it. **And census can now audit a repository it does not own without running any of it**: it reads the repository's files, measures it at level 1 with nothing installed, and lays the result out around a verdict a person wrote. Census also gained a page per dimension and per category, and the Code page draws the testing pyramid by kind.

### What earns the minor

| Layer                                                                                                                                                                                                                                                                                                                                                                                                     | PRs                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| The parent serves every repository's visual-diff console: the served repository is resolved in one place, its boards come from its own `visual-diff.config.json`, its sets run its own differ, its console wears its look, and a served worktree's capture label is named after `main`                                                                                                                    | #961, #962, #963, #965, #966, #968, #971                |
| What only the children's consoles had, ported into the parent before they delete theirs: torn's and trucutru's inventory rows, five console scenarios, pension-imss's pixel tests in their own vitest project                                                                                                                                                                                             | #970, #974, #980, #984                                  |
| Census audits a repository it does not own: `census:discover` reads it from its files alone, `census:measure --config --level 1` measures it with no install and nothing run, an audit files Health findings and a missing acceptance suite as gaps, and `census:report` lays the measurement out around a written verdict. An audit leaves the checkout byte for byte as it was, fallow's cache included | #989, #990, #991, #994, #1029                           |
| Census pages: one per dimension and one per category, alone and under each dimension, behind a filter band that stays in view and whose segments are links; the Code page's testing pyramid split by unit, integration and end to end                                                                                                                                                                     | #1002, #1006, #1009, #1021, #1024, #1025                |
| Census rows that lead somewhere: a gap row copies the `/sc:implement` prompt that closes it, a Stories row leads to its workspace and its count to that page's gaps, the home's gap list filters by workspace and folds after ten rows, the inventory records each item's docs page and first shot, Maintainability and CRAP sit beside Coverage, components carry a state badge                          | #978, #979, #983, #995, #996, #998, #1003, #1004, #1005 |
| Every census page, and the blog's posts, list and changelog, render without JavaScript; a route's loading placeholder no longer owes a story, and the routes exempt from a loading state are one list                                                                                                                                                                                                     | #1012, #1018, #1019, #1023, #1027                       |
| `pnpm push` runs the gate before git opens its connection, so a gate that waited for the machine's lock never ends as a green gate and a dropped push                                                                                                                                                                                                                                                     | #992                                                    |

### Fixes and upkeep

Census's Copy Markdown copies the page's dimension and a miss has its own frame (#1010). One close closes a shot opened after a section jump link (#1022). The console's loading placeholders frame with `vd-panel` and `vd-card` (#982). An open Dialog hydrates over the server's empty markup (#977). Turbo hashes the console's build on `VISUAL_DIFF_SERVED_ROOT` (#976). A placed tile takes its page's height, and a pasted apostrophe stays an apostrophe (#1007). `packages/ui` and census build their class names with `clsx` (#1011, #1020). The SIGINT test waits for the check, not its banner (#967). Docs say which repositories the parent's console serves, and how (#964); the blog gained five links for checking what the agents build (#960). Census's committed measurement was retaken twice (#1008, #1028). Dependencies: the minor-and-patch group of twelve, then cross-spawn 7.1.2 and ws 8.23.1 (#969, #993).

### Twelve manifests

All twelve move from 1.12.0 to 1.13.0 together. Every internal dependency is `workspace:*`, and `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

12 baselines joined and none left, so 388 becomes 400; 37 were re-accepted. The corpus is 32,165,665 bytes against a budget of 36,000,000: it shrank by 3.5 MB while growing by twelve shots.

### The index, measured rather than adjusted

Every count was measured again on the release branch. These had moved:

| Claim                             | Corrected to                                                                                                                |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| The orchestrator's 92 / 1323      | **93 / 1338**                                                                                                               |
| `packages/ui` 59 / 1010           | **59 / 1021**                                                                                                               |
| `apps/blog` 31 / 656 (653 passed) | **31 / 646 (643 passed)**: #1012 removed the loading skeletons of pages that now render without JavaScript, and their tests |
| `apps/storybook` 15 / 426         | **15 / 439**                                                                                                                |
| `apps/visual-diff-ui` 97 / 1494   | **107 / 1630**, plus its new `pixel` project, 1 / 6                                                                         |
| `apps/census` 54 / 659            | **74 / 1143**                                                                                                               |
| 89 scenarios (166 tests)          | **94 scenarios (176 tests)**                                                                                                |

Unchanged and checked: `packages/visual-diff` 11 / 519, `packages/logger` 3 / 32, `apps/manual` 17 / 153, `packages/links` 1 / 10, `apps/e2e` 4 / 53 and 2 local scenarios. The baseline count, 400, was already right: `index-integrity` holds it to the tree.

### Known gaps

**Five children deleted their consoles on 4 December, four of them before their parity checklist was recorded.** trucutru, torn, mape-tournament and jardinero-gerad went ahead of the week of shared use that was meant to come first; pension-imss, the pilot, had been compared page by page. All five are served by the parent. portafolio keeps its console until that check.

**Some of the served console's buttons do not respond on a phone.** Found in manual use on 5 December; they will be filed as Issues after a QA pass.

**An audit runs at level 1 only.** Levels 2 to 4 run the repository's code and refuse until the audit container exists. The GitHub Action that runs level 1 in a caller's own repository is the next step, pinned to this tag.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.12.0...v1.13.0

## v1.12.0 — the console shows an overlay that misses its tile and spacing that is off the token scale

_Released 2026-12-02._

Sixteen PRs since [v1.11.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.11.0) (#940 → #958), telling one story: **the console's sample data now shows what it exists to show.** Until now a deployed console could open a screenshot, but none of its sample sets had one that missed its tile, or spacing that was not a design token. The new `demo-2026-12-02` set has both, and nothing is made up: it is the collapsed Sidebar as it stood before #783 landed it on its tile, with its token ledger. Census also learned to check every design board a workspace owns, and every app route now has its own loading state.

### What earns the minor

| Layer                                                                                                                                                                                                                                                                                                                               | PRs              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| The console's demo set: the collapsed Sidebar from before #783 and CoverageList, with their token ledgers, so a shot shows a visible `difference` overlay against its tile and four `off-scale` spacing readings                                                                                                                    | #958             |
| Census checks every design board a workspace owns (PNG, scale `.json`, tile map, a place in the console's lists, a screen story behind every tile), lists them in a Boards table that a phone lays out as drawn, and opens a `board-incomplete` gap for any board not wired all the way through. The console opens `x-census-pages` | #950, #951, #953 |
| Census's home: the Summary collapses beside the title, drawn by a new `Highlights` molecule; a refresh button re-reads the screen states from `origin/main`; the trend chart and sparklines show one value per day                                                                                                                  | #940, #946, #948 |
| Every app route has its own `loading.tsx`                                                                                                                                                                                                                                                                                           | #942             |
| Census fixes: copy buttons work outside a secure context, and two workspaces with the same folder name get a page each                                                                                                                                                                                                              | #944, #947       |
| Census's home and workspace tiles, and the final frames on `x-census-pages`, are redrawn from the sample measurement their screen stories render, each at its baseline's height (closes Issue #936)                                                                                                                                 | #952, #954–#956  |
| `place-tiles.js` reads a page-wrapped document, as `export-boards.js` does                                                                                                                                                                                                                                                          | #957             |
| Dependencies: jsdom 31.0.1, with the tests that read inline styles back made independent of the format (closes Issue #937)                                                                                                                                                                                                          | #941             |

Two of the console's sample sets now ship their shots. The new one is four shots: the collapsed Sidebar in both themes, 435 px off today's baseline with the rail's icons 2px low, and CoverageList, which is unchanged and is there for its ledger. Census's one token-drift finding, Prose's inline code at `0.875em`, was the first candidate. It was dropped because it renders the same 14px as `--text-sm`.

### Twelve manifests

All twelve move from 1.11.0 to 1.12.0 together. Every internal dependency is `workspace:*`, and `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

14 baselines joined and none left, so 374 becomes 388; 20 were re-accepted. The corpus is 35,664,196 bytes against a budget of 36,000,000, raised from 32 MB by #948.

### The index, measured rather than adjusted

Every count was measured again with the turbo cache forced off. These had moved:

| Claim                             | Corrected to              |
| --------------------------------- | ------------------------- |
| The orchestrator's 91 / 1317      | **92 / 1323**             |
| `packages/ui` 58 / 1001           | **59 / 1010**             |
| `apps/blog` 30 / 632 (629 passed) | **31 / 656 (653 passed)** |
| `apps/storybook` 15 / 418         | **15 / 426**              |
| `apps/visual-diff-ui` 95 / 1478   | **97 / 1494**             |
| `apps/manual` 15 / 147            | **17 / 153**              |
| `apps/census` 44 / 582            | **54 / 659**              |

Unchanged and checked: `packages/visual-diff` 11 / 519, `packages/logger` 3 / 32, `packages/links` 1 / 10, `apps/e2e` 4 / 53, 89 scenarios (166 tests), 2 local scenarios and every coverage floor. The baseline count, 388, was already right: `index-integrity` holds it to the tree.

### Known gaps

**The demo set's off-scale readings are not the revert's.** The rail's 2px row gap and the toggle's 1px browser-default padding read `off-scale` on today's `main` too. Reverting #783 only moves pixels.

**The visual-diff dashboard's tile is one set row short.** Its four baselines were accepted with the new row. The `05-screens-visual-diff-ui` tile has not been redrawn.

**Prose's inline code still sets `font-size: 0.875em`**, the one token drift census reports.

**The committed measurement predates two cycles.** It was taken at 0988f04, so census still shows 41 gaps and 39 functions at CRAP 30 or more, where the gate's frozen list holds 28.

**A child's charts do not yet take its accent** (Issue #917). **Unit tests that pass alone can time out under the gate's parallel load** (Issue #716), and a push whose gate waited on the lock can fail after a green gate (Issue #721).

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.11.0...v1.12.0

## v1.11.0 — the gate scores CRAP, and census measures other checkouts

_Released 2026-11-30._

Seventy-seven PRs since [v1.10.3](https://github.com/climaa/acceptance-gate/releases/tag/v1.10.3) (#849 → #935), telling one story: **a function too complex for its tests can no longer land.** The gate now scores every function's CRAP from the coverage its own suites just wrote, and blocks a push or a merge that adds one at 30 or more. Most of the cycle went into making that check fair before it started blocking: every file census named as uncovered got a test, and the offenders that predate the gate went into a frozen list that only shrinks, 39 entries at first and 28 now. Census, meanwhile, learned to measure a checkout other than its own.

### What earns the minor

| Layer                                                                                                                                                                                                                                                                                         | PRs                                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| The CRAP gate: every vitest suite leaves its coverage map, `scripts/crap-gate.mjs` scores against a frozen list that `--freeze` alone writes and that may only shrink, and `crap` joins the gate's checks for a push and a merge                                                              | #902, #903, #904, #905                 |
| The frozen list shrinks: the gate's own `readHolder`, `findReceipt`, `verify` and `runCheck` are covered in process, taking the list from 39 entries to 28                                                                                                                                    | #909, #910, #911, #912                 |
| Census measures other checkouts: `census:measure --root` reads another repository's `census.config.json` and runs its turbo test prerequisites, `CENSUS_DATA_DIR` shows that measurement beside the committed one, and each instance wears its repository's name, look and design tokens      | #913, #914, #915, #918, #929, #932     |
| Census's pages: a legend for the screen-state pies and a copy-prompt button per app row, and each pseudo-workspace reads its own coverage floor                                                                                                                                               | #849, #934                             |
| Every uncovered file census named gets a test, and five coverage includes reach the code they had left out                                                                                                                                                                                    | #850–#852, #854, #856, #859, #861–#898 |
| The complexity ceiling reaches the root `scripts/`, and three functions there are brought under it                                                                                                                                                                                            | #853, #855, #857, #858                 |
| The orchestrator: the loop moves behind `runOrchestrator(deps)`, the sandbox install retries once, the planner reads `main` as the merge phase left it, the rescue never resurrects a deleted branch, PR bodies keep their code spans, and an issue stopped by an open blocker stays eligible | #899, #925–#928, #930                  |
| The gate finds the receipt of a pushed annotated tag on its commit                                                                                                                                                                                                                            | #931                                   |
| Fresh measurements at b31a358 and 0988f04                                                                                                                                                                                                                                                     | #860, #900                             |
| Dependencies: engines states only the Node floor, the minor-and-patch group (20 updates), `@cucumber/gherkin` 43 and `@ai-hero/sandcastle` 0.14.1                                                                                                                                             | #901, #906, #907, #935                 |

The committed measurement, taken at 0988f04, names 41 gaps, down from 73: all 32 uncovered files are closed, by tests rather than by rules this time. Functions at CRAP 30 or more fall from 67 to 39 in that measurement, and the gate's frozen list, written after it, has since dropped to 28. Unit tests across the workspaces grow from 5,528 to 5,952 there.

### Twelve manifests

All twelve move from 1.10.3 to 1.11.0 together. Every internal dependency is `workspace:*`, and `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

No baseline joined or left: 374, with 16 re-accepted, all census screens redrawn by #934. The corpus is 29,512,758 bytes against a budget of 32 MB.

### The index, measured rather than adjusted

Every count was measured again with the turbo cache forced off. These had moved:

| Claim                                             | Corrected to                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------ |
| The orchestrator's 69 / 1007                      | **91 / 1317**                                                                  |
| `packages/ui` 58 / 999                            | **58 / 1001**                                                                  |
| `apps/blog` 29 / 628                              | **30 / 632**                                                                   |
| `apps/storybook` 11 / 358                         | **15 / 418**                                                                   |
| `apps/visual-diff-ui` 85 / 1435                   | **95 / 1478**                                                                  |
| `apps/manual` 11 / 120                            | **15 / 147**                                                                   |
| `apps/e2e` 1 / 12                                 | **4 / 53**                                                                     |
| `apps/census` 32 / 408                            | **44 / 582**                                                                   |
| Coverage floor, `apps/blog` 64/63/63/65           | **74/68/71/77**                                                                |
| Coverage floor, `apps/census` 98/96/98/98         | **73/74/77/73**, its include now reaching `app/`, `components/` and `scripts/` |
| Coverage floor, `apps/manual` 81/80/80/81         | **88/87/83/88**                                                                |
| Coverage floor, `apps/storybook` 69/56/63/73      | **70/58/64/73**                                                                |
| Coverage floor, `apps/visual-diff-ui` 93/87/92/94 | **92/87/92/93**                                                                |

Unchanged and checked: `packages/visual-diff` 11 / 519, `packages/logger` 3 / 32, `packages/links` 1 / 10, 89 scenarios (166 tests), 2 local scenarios and 374 baselines. The index also gains the `crap` check and census's `--root`, which it did not mention.

### Known gaps

**The committed measurement predates 25 of this cycle's PRs.** It was taken at 0988f04, before the CRAP gate blocked and before the frozen list shrank, so census still shows 39 functions over 30 where the gate lists 28.

**28 functions stay frozen.** The list only shrinks, and which workspace goes next is not decided. `scripts/pen/*.js` sits outside coverage, so tests cannot lower it.

**41 gaps remain:** 15 route states, 12 missing stories, 12 incomplete components and 2 apps no scenario visits. Every route's own `loading.tsx` is Issue #933.

**census's home tiles are still drawn from a sample the page does not print** (Issue #936), and a child's charts do not yet take its accent (Issue #917).

**jsdom 31 waits on tests that read inline styles back** (Issue #937), so PR #908 stays open.

**Unit tests that pass alone can time out under the gate's parallel load** (Issue #716), and a push whose gate waited on the lock can fail after a green gate (Issue #721).

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.10.3...v1.11.0

## v1.10.3 — census counts what a story renders

_Released 2026-11-25._

Six PRs since [v1.10.2](https://github.com/climaa/acceptance-gate/releases/tag/v1.10.2) (#839 → #847), telling one story: **census counts what a story renders.** The measurement v1.10.2 shipped named 156 gaps, and most were the rule's, not the code's: a component drawn by a whole-page story still counted as having none. Two rules now match what the repository does, and 73 gaps are left.

### What earns the patch

| Layer                                                                                                                                                                          | PRs        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| The counting rules: a component counts as storied when a story reaches it through its imports and renders it, and a script its tests run as a process is not an uncovered file | #844, #845 |
| The page and its numbers: the home's notes state both rules, and a fresh `apps/census/measurement.json` is taken at 9f18c95                                                    | #846, #847 |
| Tests for three files that had none, and coverage of the console's `stories.ts` that no longer depends on a Storybook build                                                    | #839, #840 |

Gaps go from 156 to 73: 83 closed and none opened. Eighty of those close because the rule changed (74 stories, 6 scripts) and three because tests were written. Code moves from 76.4 to 76.9; Visual, Acceptance and Health stay at 91, 60 and 85.6.

### Twelve manifests

All twelve move from 1.10.2 to 1.10.3 together. Every internal dependency is `workspace:*`, and `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

No baseline joined or left: 374, with 12 re-accepted, all of census's home. The corpus is 29,436,698 bytes against a budget of 32 MB.

### The index, measured rather than adjusted

Every count was measured again with the turbo cache forced off. Three had moved:

| Claim                           | Corrected to  |
| ------------------------------- | ------------- |
| The orchestrator's 67 / 989     | **69 / 1007** |
| `apps/visual-diff-ui` 84 / 1429 | **85 / 1435** |
| `apps/census` 31 / 380          | **32 / 408**  |

Unchanged and checked: every other workspace suite, 89 scenarios (166 tests), 2 local scenarios and 374 baselines.

### Known gaps

**The measurement names 73 gaps and none has an open issue.** 32 uncovered files, 15 route states, 12 stories missing, 12 incomplete components and 2 apps no scenario visits.

**A reached component is read from source, not from a render.** The rule follows static imports inside one app and looks for the component written as JSX, so a component a story reaches but never shows in any of its states still counts.

**A script counted as run by its tests still reports zero covered lines.** Vitest's coverage cannot see a child process, so those lines stay in Code's total.

**census's home tiles still draw two sample notes the page does not print**, and are shorter than their screenshots.

**Unit tests that pass alone can time out under the gate's parallel load** (#716), and a push whose gate waited on the lock can fail after a green gate (#721).

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.10.2...v1.10.3

## v1.10.2 — census counts every workspace

_Released 2026-11-25._

Twelve PRs since [v1.10.1](https://github.com/climaa/acceptance-gate/releases/tag/v1.10.1) (#822 → #835), telling one story: **census counts every workspace.** The measurement v1.10.1 shipped still named ten workspaces it could not measure. This one names none, and the pages that show it close five of the gaps v1.10.1 listed.

### What earns the patch

| Layer                                                                                                                                                                                                     | PRs                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| The measurement: screen stories leave vitest's coverage, and a fresh `apps/census/measurement.json` taken at f2e2bc7                                                                                      | #829, #831                               |
| census's pages, against their tiles: the filtered home dims the pyramid, the gap pills and the trend chart; the stale notice, the phone's rerun lines, the band's filters and the phone's Acceptance tile | #822, #823, #824, #825, #826, #827, #834 |
| The visual differ: screen stories pin the footer's version, so a release no longer drifts them, and the baselines the strict nightly disagreed with are refreshed                                         | #828                                     |
| The console: a compare press reaches the run panel's current handler                                                                                                                                      | #833                                     |
| The gate: the docs say GitHub Actions is on, and `main`'s ruleset requires `pr.yml`'s `gate` job again                                                                                                    | #835                                     |

Gaps go from 107 to 156 and Code from 95.5 to 76.4. Neither is lost coverage: ten workspaces and script groups that were unmeasured are counted now, and census, built after the first measurement, is counted too, with 30 stories and 4 route states of its own missing. Visual moves from 88 to 91, Acceptance from 40 to 60 and Health from 84.8 to 85.6.

### Twelve manifests

All twelve move from 1.10.1 to 1.10.2 together. Every internal dependency is `workspace:*`, and `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

No baseline joined or left: 374, with 74 re-accepted. The corpus is 29,371,263 bytes against a budget of 32 MB.

### The index, measured rather than adjusted

Every count was measured again with the turbo cache forced off. Five had moved:

| Claim                           | Corrected to  |
| ------------------------------- | ------------- |
| `packages/ui` 58 / 998          | 58 / **999**  |
| `apps/blog` 28 / 626            | **29 / 628**  |
| `apps/visual-diff-ui` 83 / 1428 | **84 / 1429** |
| `apps/manual` 10 / 118          | **11 / 120**  |
| `apps/census` 28 / 372          | **31 / 380**  |

Unchanged and checked: the orchestrator's 67 / 989, every other workspace suite, 89 scenarios (166 tests), 2 local scenarios and 374 baselines.

### Known gaps

**The measurement names 156 gaps and none is an issue yet.** 86 stories missing, 41 uncovered files, 15 route states, 12 incomplete components and 2 apps no scenario visits.

**The measurement was taken before #833 and #834.** Measured again at 597f2b5, the gaps and the four headlines were the same; small figures such as the unit test count (5,472, then 5,476) had moved.

**census still differs from its tiles in places.** The score's size, table row heights, the phone's inventory rows and a few smaller ones are accepted deviations.

**The compare press's rare CI failure was not reproduced locally.** #833 fixes the window the code shows; the link to that failure is inferred.

**Unit tests that pass alone can time out under the gate's parallel load** (#716), and a push whose gate waited on the lock can fail after a green gate (#721).

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.10.1...v1.10.2

## v1.10.1 — census's pages match their drawings

_Released 2026-11-24._

Thirteen PRs since [v1.10.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.10.0) (#801 → #813), telling one story: **census's pages match their drawings.** v1.10.0 shipped census. This cycle reads its home and workspace pages against their tiles and closes the gaps that reading named.

### What earns the patch

| Layer                                                                                                                                                                                                                   | PRs                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| census's Health: the meters and the boundaries pill on Dead code, What costs points on Styling and on the workspace card, the action column on Refactor targets, and a Health tile meter that says what its figure says | #801, #802, #805, #806, #812 |
| census on a phone: vertical Icicles on the workspace and home pages, the workspace tiles and the score                                                                                                                  | #807, #808, #813             |
| Sidebar's workspace dots follow each workspace's Code, the pixel-perfect pass on the chain, and Icicle cells that keep their share below 18px                                                                           | #809, #810, #811             |
| The changelog: `changelog-deploy` waits for the release's own entry (`id="vX.Y.Z"`) instead of the bare tag, which the footer prints on every page; v1.10.0's section corrected to what its tag holds                   | #803, #804                   |

Every census row was already drawn on a board; none of these draws a new page. `changelog-deploy`'s old poll passed on its first attempt, before the rebuild it had just asked for. A test now renders the page and holds the two together, and `turbo.json` names the workflow in `test`'s inputs.

### Twelve manifests

All twelve move from 1.10.0 to 1.10.1 together. Every internal dependency is `workspace:*`, and `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

No baseline joined or left: 374, with 24 re-accepted. The corpus is 29,359,285 bytes against a budget of 32 MB.

### The index, measured rather than adjusted

Every count was measured again with the turbo cache forced off. Two had moved:

| Claim                  | Corrected to |
| ---------------------- | ------------ |
| `packages/ui` 58 / 991 | 58 / **998** |
| `apps/census` 26 / 341 | **28 / 372** |

Unchanged and checked: the orchestrator's 67 / 989, every other workspace suite, 89 scenarios (166 tests), 2 local scenarios and 374 baselines.

### Known gaps

**census still differs from its tiles in places.** The last reading of 533c56d listed nine groups. Among them: `home--filtered` does not dim the other dimensions, the `stale` notice sits too low on desktop, the phone home clips its Rerun lines, SegmentedControl is taller than drawn, and on a phone the Acceptance tile runs under Health. None is ticketed yet.

**The committed measurement is older than the pages.** `apps/census/measurement.json` was taken at 6d4ee88 on 2026-11-22 and still counts ten unmeasured workspaces that have since gained a floor.

**One test timed out under load.** `runner.test.ts` in the console failed once in the forced run and passed alone, the pattern #716 tracks.

**`nightly-determinism` is red,** on every run from 19 to 24 November. It is not a required check.

**The docs lag.** `RELEASING.md` and its neighbours still say the workflows are disabled; they are on.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.10.0...v1.10.1

## v1.10.0 — census counts what the repository covers, and names what it does not

_Released 2026-11-24._

Fifty-one PRs since [v1.9.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.9.0) (#719 → #800), telling one story: **census counts what the repository covers, and names what it does not.** v1.9.0 made every route a screen. This cycle adds a fifth site, [census](https://census.carloslima.dev), which reads one committed measurement of the repository's tests, stories, scenarios and code health and lists every gap it found.

### What earns the minor

| Layer                                                                                                                                                                                                   | PRs                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| The measurement: census's vocabulary in the glossary, the schema, its validator and the gap rules, `pnpm census:measure`, and the first measurement and history                                         | #742, #744, #745, #746, #747                                                                   |
| The census app: the shell, a home for the four dimensions, a page per workspace, and a three.js testing pyramid that falls back to the flat one where the device cannot afford it and in every capture  | #788, #789, #790, #792, #793, #794, #797, #800                                                 |
| census in the acceptance suite: a fourth built server and one scenario                                                                                                                                  | #795                                                                                           |
| census deployed: the Vercel project's configuration, analytics, outbound links, a sitemap and `robots.txt`                                                                                              | #796, #798                                                                                     |
| `packages/ui`: the Meter atom, thirteen chart and list molecules, the Sidebar, TopBar and SearchPalette organisms, chart colour roles, JetBrains Mono bold, and the passes that set them on their tiles | #769, #771, #772, #773, #774, #775, #776, #777, #778, #779, #780, #781, #782, #783, #784, #791 |
| Boards: census drawn before its code, its tiles redrawn onto the token scale, and one screens board per app                                                                                             | #722, #770, #785, #786, #787                                                                   |
| A coverage floor for all ten places the first measurement found with none                                                                                                                               | #759, #760, #761, #762, #763, #764, #765, #766, #767, #768                                     |
| The visual-diff baseline budgets, raised for census's screens                                                                                                                                           | #743                                                                                           |
| Sandcastle: the worktree sandbox's install ends itself and fetches four at a time                                                                                                                       | #758                                                                                           |
| Dependencies and the standard: Dependabot alerts #19–#21 closed, and a child carries no console screens                                                                                                 | #719, #720                                                                                     |

Every census component was drawn on its board first. The first measurement named ten places with no coverage number, each became an issue, and all ten closed inside the cycle.

### Twelve manifests

Twelve now, where v1.9.0 moved eleven: `apps/census` joins. All move to 1.10.0 together. Every internal dependency is `workspace:*`, and `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

88 baselines joined, 286 to 374: 64 for the new components and 24 census screens; 28 more were re-accepted. The corpus is 29,235,236 bytes against a budget raised from 15 to 32 MB in #743, about 2.76 MB left. The largest single PNG is 1,145,762 bytes against a per-file budget of 1.3 MB.

### The index, measured rather than adjusted

`PROJECT_INDEX.md` was stamped 2026-11-17. Every count was measured again with the turbo cache forced off (0 of 10 test tasks cached). The left column is what v1.9.0 claimed; some of these moved during the cycle:

| Claim                                        | Corrected to                                        |
| -------------------------------------------- | --------------------------------------------------- |
| Version 1.9.0                                | **1.10.0**                                          |
| Eleven manifests                             | **twelve**                                          |
| Orchestrator suite 65 files / 958 tests      | **67 / 989**                                        |
| `packages/ui` 39 / 657                       | **58 / 991**                                        |
| `apps/storybook` 11 / 335                    | 11 / **358**                                        |
| `apps/visual-diff-ui` 83 / 1419              | 83 / **1428** (1 skipped until the corpus is built) |
| `apps/e2e` unit suite 1 / 11                 | 1 / **12**                                          |
| `apps/census`: not listed                    | **26 / 335**                                        |
| `packages/ui` 31 components (17 · 7 · 5 · 2) | **48** (18 · 20 · 8 · 2)                            |
| `apps/storybook` 45 stories                  | **64** story files                                  |
| 88 acceptance scenarios (164 tests)          | **89** (166 tests)                                  |
| 286 baselines                                | **374**                                             |
| Four committed agent skills                  | **six**; two were never counted                     |
| The acceptance suite seeds three worlds      | **two**, and census boots beside them               |
| README: 30 components, nine exported boards  | **48**, **eighteen**                                |

The component count was also wrong in the cycle itself: the index said 37 while its own tier figures added up to 46. Unchanged, and measured: `apps/blog` 28 / 625 (622 passed, 3 skipped), `packages/visual-diff` 11 / 519, `apps/manual` 10 / 118, `packages/logger` 3 / 32, `packages/links` 1 / 10, 33 `sandcastle-*.mts` modules, 21 docs pages, 2 local scenarios.

### Known gaps

**census publishes a measurement older than census.** The committed file was measured on 2026-11-22 at `6d4ee88`, before the app's pages and the new components existed and before the ten coverage floors landed. It still lists ten unmeasured workspaces that are measured now.

**No gap issue is still held, because only ten of 107 gaps were filed.** The other 97 have no issue: 56 missing stories, 15 uncovered files, 12 incomplete components, 11 missing route states and 3 apps with no scenario. A fresh measurement comes before filing them, since some may have closed.

**Parts of census still drift from their tiles.** The pixel-perfect pass found nine places; #797 and #800 closed two. Open: the dead-code meters, the styling and workspace penalty lists, the refactor targets' actions, the mobile icicle, two mobile controls, and the sidebar's dots.

**census shows no version.** Its pages have no footer, and the sibling sites' footers do not link to it. Both wait for a tile.

**Some floors are low.** Each is set under what its suite measured: `apps/e2e`'s own scripts sit at 2% of lines and `scripts/` at 26%. They stop a fall; they do not claim coverage.

**The docs still say the workflows are disabled.** GitHub Actions is running again, `changelog-deploy.yml` and the per-PR `gate` included; `RELEASING.md`, `AGENTS.md`, `README.md` and `PROJECT_INDEX.md` describe them as off.

**The gate is still a hook, not a required check.** A push with `--no-verify` reaches `main` ungated. A push whose gate waited on the machine lock can also fail after a green gate, because GitHub closes the SSH connection ([#721](https://github.com/climaa/acceptance-gate/issues/721)).

**Unit tests still time out under parallel load now and then** ([#716](https://github.com/climaa/acceptance-gate/issues/716)).

**The ledger still reads spacing only.** Colour, type and radius are not measured.

**Upstream and unchanged:** [#68](https://github.com/climaa/acceptance-gate/issues/68) ESLint 10 is unreachable, and [#47](https://github.com/climaa/acceptance-gate/issues/47) TypeScript 7 is blocked.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.9.0...v1.10.0

## v1.9.0 — every route is a screen, and the gate stops refusing a correct tree

_Released 2026-11-17._

Thirty-eight PRs since [v1.8.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.8.0) (#665 → #717), telling one story: **every route is a screen, and the gate stops refusing a correct tree.** v1.8.0 baselined the console's own pages. This cycle makes every route in the repository a screen — the blog and the manual join the console in the corpus — and spends the rest on the machinery around it: the local gate and Sandcastle stop refusing a correct tree for reasons that were never the code's.

### What earns the minor

| Layer                                                                                                                                                                                                                                                                                                                     | PRs                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Every route is a screen: the blog and the manual join the console in `APP_ROOTS`, each page rendered through a screen component its story draws in the app's own frame, and a test fails on a page no story claims                                                                                                        | #700                                                                   |
| A comparison is read against its before only; the design board moves to the shot view, and the folded spacing readings carry off-scale and raw-on-scale badges, drawn first and then built                                                                                                                                | #666, #696, #707, #712, #713                                           |
| The token ledger traces every element a screen walks, so light and dark name the same spacing, and a story that draws nothing on purpose records an empty ledger instead of a warning                                                                                                                                     | #665, #667                                                             |
| `packages/ui`: a `caption-strong` text role, a dialog title on `--leading-tight`, and `Table`'s `hideHeader`, with which the console passes axe's best-practice rules and reflows at 320px                                                                                                                                | #699, #701, #703                                                       |
| The console's Storybook links follow the page's host and each story's Storybook root                                                                                                                                                                                                                                      | #686                                                                   |
| The local gate: one gate per machine across checkouts, one vitest timeout preset and floor for every workspace, pnpm holding releases back three days, and a sandbox gate that skips e2e and writes no receipt                                                                                                            | #682, #689, #691, #692                                                 |
| Boards: the export refuses a clipped tile, a redrawn tile is carried up the tiers with `where-drawn` to list where, and `tile-diff` subtracts a screenshot from its tile                                                                                                                                                  | #668, #687, #693                                                       |
| Sandcastle stops failing a correct run: Docker preflight, HTTPS pushes, a held issue stays held, a refused or unpublished push holds its issue, the sandbox bounds turbo, the merger ticks only what the PR ticked and always comments, the image guard checks the CLI and its age, and a queue-resolved conflict says so | #673, #674, #675, #676, #677, #679, #680, #684, #685, #708, #709, #715 |
| Tests that failed a correct tree: the git and api suites warm the index, the label step reads today in UTC, and no browser the suite drives counts in Web Analytics                                                                                                                                                       | #688, #690, #694, #702                                                 |
| Docs: why the repo exists on the README and the blog home, the pen CLI when the Pencil MCP cannot reach Pen.app, the Next.js rules block, and pension-imss joins the child projects                                                                                                                                       | #670, #671, #695, #717                                                 |

Most of the cycle's PRs are fixes, and most of those are Sandcastle's. They came from one ledger kept across overnight runs: each failure that recurred became an issue here, landed here first, then was ported to the children.

### Eleven manifests

The same eleven as v1.8.0 move to 1.9.0 together. Every internal dependency is `workspace:*`, and `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

48 baselines joined, 238 to 286: 32 blog and 12 manual screens, and the console's shot view loaded as a page; 19 more were re-accepted. The corpus is 14,412,117 bytes against a budget raised from 8 to 15 MB in #700, about 0.59 MB left. `packages/visual-diff/README.md` still named the 8 MB budget, and now names 15.

### The index, measured rather than adjusted

`PROJECT_INDEX.md` was stamped 2026-11-05. Every count was measured again with the turbo cache forced off (0 of 9 test tasks cached):

| Claim                                                     | Corrected to                                        |
| --------------------------------------------------------- | --------------------------------------------------- |
| Version 1.8.0                                             | **1.9.0**                                           |
| Orchestrator 27 `sandcastle-*.mts` modules (29 at v1.8.0) | **33**                                              |
| Orchestrator suite 49 files / 817 tests                   | **65 / 958**                                        |
| `packages/ui` 39 / 649                                    | 39 / **657**                                        |
| `apps/blog` 28 / 578 (575 passed, 3 skipped)              | 28 / **625** (622 passed, 3 skipped)                |
| `apps/storybook` 8 / 264                                  | **11 / 335**                                        |
| `apps/visual-diff-ui` 82 / 1399                           | **83 / 1419** (1 skipped until the corpus is built) |
| `packages/visual-diff` 11 / 505                           | 11 / **519**                                        |
| `apps/e2e` unit suite: not listed                         | **1 / 11** (the analytics guard)                    |
| `apps/storybook` 35 stories, 19 docs pages                | **45** stories, **21** docs pages                   |
| 87 acceptance scenarios (162 tests)                       | **88** (164 tests)                                  |

Unchanged, and measured: `apps/manual` 10 / 118, `packages/logger` 3 / 32, `packages/links` 1 / 10, 2 local scenarios, 286 baselines.

### Known gaps

**Publishing does not refresh `/changelog` by itself.** `changelog-deploy.yml` is disabled with the rest; this release's page was rebuilt by firing the blog's deploy hook by hand.

**The gate is still a hook, not a check.** A push with `--no-verify`, or from a fresh worktree before `pnpm install` has installed the hook, reaches `main` ungated.

**Unit tests still time out under the gate's parallel load now and then.** The shared 20 s preset and the half-the-cores concurrency cut it down without ending it; [#716](https://github.com/climaa/acceptance-gate/issues/716) tracks the slow copies of `runner.test.ts` and `seed.test.ts` here and in every child.

**The corpus budget is tight again.** About 0.59 MB is left after this cycle's raise.

**The README still carries the `pr.yml` badge,** a workflow that no longer runs.

**The ledger still reads spacing only.** Colour, type and radius are not measured.

**Three moderate Dependabot alerts are open.** `next` (fixed in 16.4.5, reported the day of this release, younger than the three-day hold #689 put on installs) and `minimatch` and `glob` (fixed in 11.0.1 and 14.0.2, open since 2026-11-05). They wait for the next dependency bump.

**Upstream and unchanged:** [#68](https://github.com/climaa/acceptance-gate/issues/68) ESLint 10 is unreachable, and [#47](https://github.com/climaa/acceptance-gate/issues/47) TypeScript 7 is blocked.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.8.0...v1.9.0

## v1.8.0 — the console's own pages join the corpus, each one drawn on a board

_Released 2026-11-05._

Thirty-nine PRs since [v1.7.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.7.0) (#604 → #663), telling one story: **the console's own pages join the corpus, each one drawn on a board.** v1.7.0 held every design-system story to its tile. This cycle does the same for whole pages, and tightens the gate that checks them.

### What earns the minor

| Layer                                                                                                                                                                                                                              | PRs                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| A fifth capture tier, `screens`: the console's dashboard, report, comparison modal, set viewer and shot view are storied, baselined and drawn on `05-screens`, which pages by height, and the set and report split the tier by app | #626, #627, #628, #656       |
| The differ serves the children: a locale axis for listed stories, stories from more than one Storybook build, `ui-native` tiers and a mobile-only tag                                                                              | #621, #654                   |
| Boards hold more: raw colours, sizes once a project declares its scale, tiles drawn ahead of their stories, a rules-only run with no Storybook build, and page boards that share components through a `.lib.pen`                   | #607, #608, #638, #662       |
| The gate refuses more: a Node off `.nvmrc`, a Vitest skip, todo or only in a unit test, and a Sandcastle run says whether `main` has a receipt                                                                                     | #636, #637, #639             |
| Sandcastle's queue resolves a conflict that only adds `CHANGELOG.md` lines, the planner sees every open issue, and the empty-plan rescue publishes its branches                                                                    | #611, #619, #640             |
| The pixel perfect session starts from the console's shot view, and reads a tile's seam and top edge correctly; the third-party `ui-ux-pro-max` design reference is vendored                                                        | #629, #630, #634, #644       |
| The console: the overlay opens on the difference blend, ⌥ ← → walks the shot view, a desktop shot fits its pane, the header names its project, and a deployed console draws the canonical baselines card                           | #606, #613, #614, #652, #655 |
| `packages/ui` lands on its tiles: a `Text` atom with typography roles, prose tables, cards, dialogs and post templates, and the four stories with no box are captured in an absence frame                                          | #623, #635, #641, #642, #653 |
| The blog: `/about` points at the skills record on carloslima.dev                                                                                                                                                                   | #663                         |
| Docs: page boards named for their app, torn joins the child projects, and the pen CLI's limits                                                                                                                                     | #604, #609, #622             |
| Dependencies: three grouped bumps, Node's floor at 22.19 for undici 8, and Storybook 10.6.2 with dompurify 3.4.17, which close the open alerts                                                                                     | #605, #624, #625, #631, #633 |

### Eleven manifests

The same eleven as v1.7.0 move to 1.8.0 together. Every internal dependency is `workspace:*`, and `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched.

### The corpus

34 baselines joined, 204 to 238. The corpus is 7,646,611 bytes against a budget raised from 5 to 8 MB, about 0.35 MB left.

### The index, measured rather than adjusted

`PROJECT_INDEX.md` was stamped 2026-10-21. Every count was measured again with the turbo cache forced off (0 of 8 test tasks cached):

| Claim                                        | Corrected to                         |
| -------------------------------------------- | ------------------------------------ |
| Version 1.7.0                                | **1.8.0**                            |
| Orchestrator suite 43 files / 706 tests      | **49 / 817**                         |
| `packages/ui` 38 / 634                       | **39 / 649**                         |
| `apps/blog` 28 / 576 (573 passed, 3 skipped) | 28 / **578** (575 passed, 3 skipped) |
| `apps/storybook` 7 / 235                     | **8 / 264**                          |
| `apps/visual-diff-ui` 76 / 1312              | **82 / 1399**                        |
| `packages/visual-diff` 11 / 458              | 11 / **505**                         |
| `apps/storybook` 30 stories                  | **35**                               |

Unchanged, and measured: `apps/manual` 10 / 118, `packages/logger` 3 / 32, `packages/links` 1 / 10, 87 acceptance scenarios (162 tests), 2 local scenarios.

### Known gaps

**Publishing does not refresh `/changelog` by itself.** `changelog-deploy.yml` is disabled with the rest, so each release session rebuilds the blog by hand or accepts a stale page, as `RELEASING.md` describes.

**The gate is still a hook, not a check.** A push with `--no-verify`, or from a fresh worktree before `pnpm install` has installed the hook, reaches `main` ungated.

**The README still tells the Actions story.** Its badge, pipeline diagram and loop section describe `pr.yml`, as v1.7.0 recorded.

**The corpus budget is tight again.** About 0.35 MB is left after this cycle's raise.

**The `/about` board lags the page in two places.** It keeps "Blog" as the active nav item, and the page's Portfolio line says "two projects".

**The ledger still reads spacing only.** Colour, type and radius are not measured.

**Upstream and unchanged:** [#68](https://github.com/climaa/acceptance-gate/issues/68) ESLint 10 is unreachable, and [#47](https://github.com/climaa/acceptance-gate/issues/47) TypeScript 7 is blocked.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.7.0...v1.8.0

## v1.7.0 — every story has its tile on the board, and the gate holds them to each other

_Released 2026-10-21._

Forty-six PRs since [v1.6.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.6.0) (#517, #554 → #602), telling one story: **every story has its tile on the board, and the gate holds them to each other.**

### What earns the minor

| Layer                                                                                                                                                                                                                                                                                                                                                                             | PRs                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| The design boards are the inventory, built to one standard: one `.pen` per board, the four tier boards draw one tile per story named by its variant key, colours follow the theme, every export carries a sidecar stating the scale drawn, page tiles are drawn from the rendered stories, and a fifth tier board, `05-screens`, is defined for a project that captures its pages | #576, #590, #591, #592, #597, #599, #601, #602       |
| The `boards` check holds that inventory to the tree: every planned story has its tile and every tile a story, read from the board files themselves, with a child skipping the stories its parent draws, and the agents are told a story ships with its tile                                                                                                                       | #594, #595, #596, #598                               |
| The shot view reads a screenshot against its tile: it opens on the story's tile of the board, a pinned crop fills its pane with the screenshot following at one scale, clearing a crop fits the whole board, a variant opens on the board page that draws it, and the title opens the story in Storybook                                                                          | #565, #566, #567, #568, #569, #573, #600             |
| The overlay becomes an instrument: a difference blend to see drift by eye, a choice of which layer the nudge moves, nudges by touch, a grid, a centred stage at its own height, and every one of those settings in the URL                                                                                                                                                        | #558, #559, #560, #561, #577, #578                   |
| The console's states are links, and its pages tidy their own house: a filtered set and a compare pair are addresses, a report is deleted from its own page, reports list in run order, a clean run draws no review controls, and the sets table keeps room for the label                                                                                                          | #557, #562, #563, #564, #571, #572, #574, #579, #584 |
| The gate runs on your machine: `.husky/pre-push` runs `pnpm gate` before every push, the per-PR workflows are off, and `RELEASING.md` ships by the `production` ref move alone                                                                                                                                                                                                    | #554, #580, #581, #582                               |
| `CHANGELOG.md` is the changelog's source, and this body is copied from it                                                                                                                                                                                                                                                                                                         | #556                                                 |
| Turbo's cache keys on the committed design boards wherever a task reads them: the console's tests and Storybook's build                                                                                                                                                                                                                                                           | #585, #593                                           |
| The differ measures colour distance with pixelmatch 8 (OKLab with HyAB, not YIQ), and no baseline had to be accepted again                                                                                                                                                                                                                                                        | #517, #555                                           |
| The owner's own page views can be opted out of analytics with `?va-disable=1`                                                                                                                                                                                                                                                                                                     | #570                                                 |
| The blog: _the merge that passed every check and did not ship_                                                                                                                                                                                                                                                                                                                    | #575                                                 |
| Dependencies: mermaid 12.2.0 for katex 0.18, and handlebars 4.7.10 by the repository's first `pnpm` override                                                                                                                                                                                                                                                                      | #583                                                 |

v1.6.0 put the design board beside the screenshot. This cycle made the board something that can be wrong. Each story is drawn once, as a tile named by the same variant key as its screenshot, and the `boards` check fails when a story has no tile or a tile has no story. The shot view and the overlay are the reading side of that contract: they open on the tile, not on the whole board, and everything they show can be sent as a link. A tile is still reference beside a comparison. It is never a side of one and never carries a bucket.

The gate moved in the same cycle, for a reason that has nothing to do with design. Actions minutes ran out, so the checks `pr.yml` ran now run in a `pre-push` hook from one list in `scripts/gate/manifest.mjs`. Nothing that was gated before goes ungated, but a hook can be skipped where a required check could not. That is named below rather than smoothed over.

### Eleven manifests

The same eleven as v1.6.0 move to 1.7.0 together. Nothing publishes to npm and every workspace is private, so the version is a coherence marker rather than a distribution fact. Every internal dependency is `workspace:*`, and `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched, verified rather than assumed.

### The index, measured rather than adjusted

`PROJECT_INDEX.md` was stamped 2026-10-18. Every count was measured again with the turbo cache forced off (0 of 8 test tasks cached):

| Claim                                          | Corrected to                                                                                                                               |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Orchestrator suite 41 files / 680 tests        | **43 / 706**                                                                                                                               |
| `packages/ui` 38 / 630                         | **38 / 634**                                                                                                                               |
| `apps/blog` 28 / 563 (560 passed, 3 skipped)   | **28 / 576** (573 passed, 3 skipped)                                                                                                       |
| `apps/storybook` 7 / 200                       | **7 / 235**                                                                                                                                |
| `apps/visual-diff-ui` 74 / 1242 (1 skipped)    | **76 / 1312** (none skipped)                                                                                                               |
| `apps/manual` 10 / 117                         | **10 / 118**                                                                                                                               |
| `packages/logger` 2 / 20                       | **3 / 32**                                                                                                                                 |
| CI: `pr.yml`'s `gate`, the only required check | **`pnpm gate` from `.husky/pre-push`**; the applied ruleset requires no check, and the committed `rulesets/main.json` no longer matches it |
| README: four exported boards                   | **nine**                                                                                                                                   |

The structure tree now describes the shot view opening on a tile, the overlay's link and the report's own delete, and lists `scripts/gate/`. Unchanged, and measured: `packages/visual-diff` 11 / 458, `packages/links` 1 / 10, 87 acceptance scenarios (162 tests), the two-scenario local lane, 29 stories, 19 docs pages, 27 orchestrator modules, `next` ^16.4.0 and `turbo` ^2.11.7. The committed baselines went from 200 to 204 with #571, and `index-integrity` held the index to that count when it landed.

### Known gaps

**The gate is a hook, not a check.** Every workflow is disabled and `main` requires no status check. A push with `--no-verify`, or from a fresh worktree before `pnpm install` has installed the hook, reaches `main` ungated.

**The README still tells the Actions story.** Its `pr` badge, its pipeline diagram and its loop section describe `pr.yml`'s `gate` and `gate.needs`. This release corrected the counts; rewriting that narrative is its own change.

**Publishing does not refresh `/changelog` by itself.** `changelog-deploy.yml` is disabled with the rest, so each release session rebuilds the blog by hand or accepts a stale page, as `RELEASING.md` describes.

**The ledger still reads spacing only.** Colour, type and radius are not measured.

**Upstream and unchanged:** [#68](https://github.com/climaa/acceptance-gate/issues/68) ESLint 10 is unreachable, and [#47](https://github.com/climaa/acceptance-gate/issues/47) TypeScript 7 is blocked. Dependabot ignores both majors on purpose.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.6.0...v1.7.0

## v1.6.0 — a screenshot is read against its design board, down to the design token

_Released 2026-10-18._

Sixty-five PRs since [v1.5.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.5.0) (#469 → #552), telling one story: **a screenshot is read against its design board, down to the design token.**

### What earns the minor

| Layer                                                                                                                                                                                                                                                                         | PRs                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| A comparison is a link you can send, and opens beside the design board it was drawn from                                                                                                                                                                                      | #500, #502, #503                                                             |
| The token ledger: every console capture records the spacing it measured, each value classified against the design-token scale, and the design view lists those readings in design-token terms — a focused reading lights its box, and a report records which readings changed | #506, #507, #510, #515, #522, #523, #527, #528, #530, #532, #534, #535, #536 |
| The shot view: a screenshot in a set opens beside its design board, and PanZoom learns to draw marks, follow another view, take a crop, and magnify past an image's own pixels                                                                                                | #525, #541, #542, #543, #544, #545, #546, #548, #549                         |
| The boards drew each of those before the code did: PanZoom's marks, the design view's readings, the set shot view and decision D7                                                                                                                                             | #524, #526, #537                                                             |
| The blog's index is paged four posts at a time, each page at its own address, through a new Pagination molecule that speaks the caller's language                                                                                                                             | #485, #486, #487, #488, #491, #492, #494                                     |
| Every page on all four surfaces previews as itself — its own card, its own canonical address                                                                                                                                                                                  | #493, #495, #496, #511, #512, #513                                           |
| The console: compare A ⇄ B starts the comparison, set-row badges sit under the values they qualify, run parameters open folded, and the sample console shows the corpus's latest movement                                                                                     | #480, #482, #501, #514                                                       |
| The footer ends its copyright line with the release it was built from                                                                                                                                                                                                         | #483                                                                         |
| Production ships from a `production` branch, and since #552 no other branch creates a deployment                                                                                                                                                                              | #518, #519, #550, #552                                                       |
| A capture never reads a Storybook build older than the components; a bucket-count scenario that could never fail is gone                                                                                                                                                      | #477, #478, #551                                                             |
| Sandcastle: the merger runs on Sonnet 5.5 and merges a CLEAN PR whose auto-merge never armed; sandbox git setup waits 60 s; turbo's cache lives in `/tmp` for the whole sandbox                                                                                               | #474, #475, #476, #479                                                       |
| The index lists the child projects that carry copies of the shared tooling                                                                                                                                                                                                    | #481                                                                         |
| Dependencies, among them Sentry 10 → 11, Storybook's warnings under Vite 8.3.1, and the vulnerable transitives that fit their ranges                                                                                                                                          | #469, #470, #471, #472, #473, #484, #516                                     |

The two big threads answer one question: when a screenshot moved, did it move toward the design or away from it? A pixel diff says only that something changed. The design board says what the screenshot was meant to look like, and the token ledger says whether the spacing it measured is a step of the scale or an off-scale value. Neither of them is a side of a comparison or carries a bucket. The differ still detects change rather than correctness, and the ledger is reference beside it. #523 renamed a reading's verdict to a classification so that the code stopped implying otherwise.

The deploy rows are the cost side of the same cycle. Building production on every merge took the Hobby plan's deployment storage to 75% in a fortnight, and preview builds spent its daily cap. #518 moved production to its own branch and #550 opted every other branch out in `vercel.json`. That opt-out held in the private child projects but not here: pushes to this public repository still created a deployment per project. #552 turned Git deployments off on all four projects. Its own push and merge created none, and moving `production` still deploys, as this release did.

### Eleven manifests

The same eleven as v1.5.0 move to 1.6.0 together. Nothing publishes to npm and every workspace is private, so the version is a coherence marker rather than a distribution fact. Every internal dependency is `workspace:*`, and `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched, verified rather than assumed.

### The index, measured rather than adjusted

`PROJECT_INDEX.md` was stamped 2026-09-26. Every count was measured again with the turbo cache forced off (0 of 8 test tasks cached):

| Claim                                                                       | Corrected to                                                                      |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Orchestrator suite 39 files / 656 tests                                     | **41 / 680**                                                                      |
| `packages/ui` 35 / 512, 28 components (16 · 6 · 4 · 2)                      | **38 / 630**, **30** components (16 atoms, 7 molecules, 5 organisms, 2 templates) |
| `apps/blog` 26 / 514 (511 passed, 3 skipped)                                | **28 / 563** (560 passed, 3 skipped)                                              |
| `packages/visual-diff` 10 / 327                                             | **11 / 458**                                                                      |
| `apps/storybook` 6 / 186                                                    | **7 / 200**                                                                       |
| `apps/visual-diff-ui` 56 / 938                                              | **74 / 1242** (1 skipped)                                                         |
| `apps/manual` 7 / 92                                                        | **10 / 117**                                                                      |
| 53 acceptance scenarios                                                     | **87** (162 tests)                                                                |
| 27 stories                                                                  | **29**                                                                            |
| `next` ^16.3.5, `turbo` ^2.11.2 (and ^2.10.11 in the configuration section) | **^16.4.0**, **^2.11.7** in both                                                  |

The structure tree also lacked this cycle's features: the console's comparison links, design-board reading and shot view, the differ's token ledger, and the blog's paged index. It now describes them, and README's component row moved from 28 to 30. Unchanged, and measured: `packages/logger` 2 / 20, `packages/links` 1 / 10, the two-scenario local lane, 200 committed baselines, 19 docs pages and 27 orchestrator modules.

### Known gaps

**The ledger reads spacing only.** Colour, type and radius are not measured. It is reference beside a comparison and never decides a bucket or an exit code, so a capture full of off-scale values still passes.

**The pixelmatch 7 → 8 bump waits.** [#517](https://github.com/climaa/acceptance-gate/pull/517) is a major version of the differ's comparison library, so it can move pixel results. It needs a session that reviews the baselines rather than an auto-merge.

**The Git setting does less, and more, than its name says.** With `createDeployments` disabled, a push to any branch but `production` creates nothing, yet a move of `production` still deploys. #552 assumed the opposite and added a deploy-hook step to `RELEASING.md`. Shipping this release fired both, so each project built twice. The hook step is being removed, and the blog keeps its hook only for the `/changelog` refresh.

**Upstream and unchanged:** [#68](https://github.com/climaa/acceptance-gate/issues/68) ESLint 10 is unreachable, and [#47](https://github.com/climaa/acceptance-gate/issues/47) TypeScript 7 is blocked. Dependabot ignores both majors on purpose.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.5.0...v1.6.0

## v1.5.0 — the console works from a phone on a bad connection

_Released 2026-09-26._

Fifteen PRs since [v1.4.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.4.0) (#453 → #467), telling one story: **the console works from a phone on a bad connection, and says more before you open anything.**

### What earns the minor

| Layer                                                                                                                                                                       | PRs                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Every browser request from the console gives up after 30 seconds, so a stalled confirm says so instead of spinning, and a stalled poll no longer stops the job log for good | #465                   |
| A report row carries its bucket chips, and each chip opens the report already filtered to that bucket                                                                       | #466                   |
| A set that repeats an older set's sha is marked `same sha`, so a second capture of one commit reads as a repeat rather than as a change                                     | #467                   |
| The manual puts its way in above the prose, and gains a five-step tour that links into the console instead of photographing it                                              | #458, #459             |
| The published Storybook counts its readers, the fourth surface to do so                                                                                                     | #457                   |
| Links between the five surfaces say where they came from                                                                                                                    | #461                   |
| `PROJECT_INDEX.md` is held to the repository by a gate, and the release standard is written down as `RELEASING.md`                                                          | #453, #454             |
| The dialog story stops photographing the browser's own button                                                                                                               | #460                   |
| The Sandcastle judgment roles run on Opus 5.5 at medium effort                                                                                                              | #462                   |
| Dependencies, among them mermaid 11 → 12 and dotenv 17 → 18                                                                                                                 | #455, #456, #463, #464 |

The three console PRs came from using it where it had never been used. Opened on a phone over a VPN from a train, the console hung on the first dropped packet. `fetch` has no timeout of its own, so a delete neither landed nor failed, and the job poller, which schedules its next poll only once the current one returns, stopped for good on a single stalled request. Thirty seconds is generous on purpose: a limit tight enough to be felt on a good connection would fail requests that were only slow. The chips and the badge answer the same reader. A phone makes every opened report a round trip, so the dashboard now says what each comparison found and which sets are the same commit twice.

#464 is a dependency bump that would have broken every local build. dotenv 18 ships its own `dotenv` command, and it replaced dotenv-cli's under the same name. Every root script that wraps turbo then exited 1 with dotenv's usage message. CI stayed green, because its jobs call `pnpm turbo run` directly and never go through those scripts. The PR moved the scripts to `dotenv run -q --override --` and removed dotenv-cli before it merged.

### Eleven manifests, not ten

`packages/links` is new this cycle. #461 added it to hold `tagOutbound` and the list of sources it tags a link with, so the eleven manifests move together. Nothing publishes to npm and every workspace is private, so the version is a coherence marker rather than a distribution fact. Every internal dependency is `workspace:*`, and `pnpm install --frozen-lockfile` resolves with `pnpm-lock.yaml` untouched, verified rather than assumed.

### The index, measured rather than adjusted

`PROJECT_INDEX.md` was stamped 2026-09-14. Every count was measured again with the turbo cache forced off:

| Claim                                                  | Corrected to                                                  |
| ------------------------------------------------------ | ------------------------------------------------------------- |
| Orchestrator suite 39 files / 654 tests                | 39 / **656**                                                  |
| `apps/visual-diff-ui` 56 / 928                         | 56 / **938**                                                  |
| `next` ^16.3.2 / `react` ^19.2.8, "blog and storybook" | **^16.3.5 / ^19.3.0**, used by the console and the manual too |
| `turbo` ^2.10.11                                       | **^2.11.2**                                                   |
| No mention of dotenv                                   | **dotenv 18**, whose own CLI wraps every root turbo script    |

The console's entry in the structure tree and README's status row also lacked this release's three console changes, and now describe them. Unchanged, and measured: `packages/ui` 35 / 512, `apps/blog` 26 / 514 (511 passed, 3 skipped), `packages/visual-diff` 10 / 327, `apps/storybook` 6 / 186, `packages/logger` 2 / 20, `apps/manual` 7 / 92, `packages/links` 1 / 10, 53 acceptance scenarios and the two-scenario local lane, 160 committed baselines, 28 components in four tiers, 27 stories and 19 docs pages.

### Known gaps

**The changelog is showing its unavailable note.** `changelog-check` failed on 2026-09-26: the deployed `/changelog` says the releases could not be loaded when the page was built. `changelog-deploy` has still never run green, so publishing this release cannot count on the blog rebuilding to show it. The build-time fetch, or the credential it uses, is the fault to find next.

**The board and the code disagree on one chip.** Board 04 draws `changed` in the danger tone, and the console draws it in the accent tone. This predates this release, and #466 followed the board rather than choosing between them.

**Jobs from another device go through a proxy outside this repository.** The console's localhost guard is unchanged and still refuses a job whose `Host` is not loopback. Running jobs from a phone on the LAN or a VPN works through a small proxy on the machine that runs the console, which this repository does not ship.

**Upstream and unchanged:** [#68](https://github.com/climaa/acceptance-gate/issues/68) ESLint 10 is unreachable, and [#47](https://github.com/climaa/acceptance-gate/issues/47) TypeScript 7 is blocked. Dependabot ignores both majors on purpose.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.4.0...v1.5.0

## v1.4.0 — the screenshot corpus can be looked at, not only compared

_Released 2026-09-12._

Eighteen PRs since [v1.3.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.3.0) (#429 → #451), telling one story: **the screenshot corpus can be looked at, not only compared.**

### What earns the minor

| Layer                                                                                                               | PRs                    |
| ------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| The set viewer — `/set/[label]`, every screenshot grouped by the story it belongs to, under its tier                | #448                   |
| A sample set that ships its shots, so the deployed console has one to open                                          | #449                   |
| A pinned filter bar over it — theme and viewport, each strip leading with `auto`                                    | #450                   |
| The releases get read on the blog, not only on github.com                                                           | #429                   |
| Each release opens its own conversation                                                                             | #430                   |
| `/changelog` says what the repository **is** before the first version                                               | #435                   |
| `/about` points at the portfolio three times, as a link and never a redirect                                        | #451                   |
| A post slug shape-checked before it reaches the filesystem                                                          | #438                   |
| The local console asks who a mutation came from                                                                     | #436                   |
| The wand glyph pinned to the story the differ photographs                                                           | #437                   |
| A wide table scrolls itself instead of the page                                                                     | #443                   |
| The four apps live on carloslima.dev, so the repo says so                                                           | #447                   |
| Two posts — the board as the part of a spec an agent cannot infer, and why GitHub bills jobs rather than wall clock | #441, #442             |
| Dependencies, the last of them vitest 4 → 5 across every workspace                                                  | #439, #440, #444, #445 |

This repository has photographed its design system since 1.0.0 and offered no way to look at the photographs. You could compare two screenshot sets and read the verdict; you could not open a set and see what was in it — which is a strange gap in a repo whose subject is its own evidence. The viewer draws each shot at its own ratio and never upscales or crops it, so a 12px-tall atom reads as a shot rather than as a gap in the layout: the pixels are the evidence, and resizing them to look tidy would be editing the evidence. [#449](https://github.com/climaa/acceptance-gate/pull/449) matters more than its one line suggests — a route that only works on a checkout is a route most readers never see. And 160 screenshots across 63 stories is long enough that the tier nav scrolled away, so a reviewer checking dark contrast read the 80 they did not want in order to reach the 80 they did; [#450](https://github.com/climaa/acceptance-gate/pull/450)'s filters are native radios read through `:has()`, so the page carries 160 images and still hydrates nothing.

### Ten manifests, still ten

No new workspace this cycle — the first release since 1.1.0 that adds none. The reason for lockstep is the one 1.0.0 stated and every release since has kept: nothing publishes to npm, every workspace is private, so the version is a coherence marker rather than a distribution fact. Every internal dependency is `workspace:*`, so `pnpm-lock.yaml` is unaffected and `--frozen-lockfile` still resolves — verified rather than assumed.

### The index, measured rather than adjusted

`PROJECT_INDEX.md` was stamped 2026-08-31 and had drifted in both directions and by omission:

| Claim                            | Corrected to                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| `apps/blog` 18 files / 378 tests | **26** / **513** (510 passed, 3 skipped)                                                      |
| `apps/visual-diff-ui` 53 / 829   | **56** / **928**                                                                              |
| `apps/storybook` 5 / 128         | 5 / **131**                                                                                   |
| 44 acceptance scenarios          | **53** (`EXPECTED_SCENARIOS`)                                                                 |
| 158 committed baselines          | **160**                                                                                       |
| `packages/ui` 26 stories         | **27** — which the index's own "every one storied but Stack" already implied of 28 components |
| `build.env` is two variables     | **four**; #429 added `BLOG_RELEASES_FIXTURE` and `GITHUB_TOKEN`                               |

The structure tree had also lost three of this release's own routes: `/changelog`, `/set/[label]`, and both changelog workflows. Unchanged, and verified rather than assumed: the orchestrator's own suite (39 / 654), `packages/ui` (35 / 512), `packages/visual-diff` (10 / 327), `packages/logger` (2 / 20), `apps/manual` (6 / 69), the two-scenario local lane, 28 components in four tiers, 19 Storybook docs pages.

These corrections landed in [#453](https://github.com/climaa/acceptance-gate/pull/453), after this tag rather than with it — which is the first of the gaps below.

### Known gaps

**This release was cut without its index audit, and these notes were first published without their shape.** The body was the release commit's message pasted whole — no thesis, no table, no corrections, no gaps — which made it the only entry on `/changelog` rendering as an unbroken wall, on a page whose own post says every release since 1.0.0 has the same four parts. The cause was that the standard lived only in that post and nowhere in the repository, so nothing went red when the release PR bumped ten manifests and stopped. [#453](https://github.com/climaa/acceptance-gate/pull/453) writes it down as `RELEASING.md`, carries the index and README refresh that belonged here, and rewrote this body.

**`changelog-deploy` has never run green.** Its `BLOG_DEPLOY_HOOK_URL` secret is stored empty, so publishing this tag could not ask the blog to rebuild — the one edge that puts a release on the site failed silently at the moment it was needed. The workflow anticipated a skipped build and a replayed cache, and polls the live page rather than trusting the API for exactly that reason; what it did not anticipate was an empty credential that reads as set.

**Upstream and unchanged:** [#68](https://github.com/climaa/acceptance-gate/issues/68) ESLint 10 is unreachable, [#47](https://github.com/climaa/acceptance-gate/issues/47) TypeScript 7 is blocked. Dependabot ignores both majors on purpose.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.3.0...v1.4.0

## v1.3.0 — the console gets a manual, generated from what it already tests

_Released 2026-08-31._

Seventeen PRs since [v1.2.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.2.0) (#409 → #427), telling one story: **the visual-diff console now has an end-user manual, and it cannot drift from what it describes.**

### What earns the minor

| Layer                                                                                                                        | PRs              |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `@gate/manual` — three pages (console, report, sample) parsed at build time from the acceptance suite's own `.feature` files | #414             |
| The step renderer, drawn on the board first                                                                                  | #415, #416       |
| `StepList` promoted to a `packages/ui` molecule, shared by the manual and the console                                        | #417             |
| "snapshot" retired from both surfaces' own words                                                                             | #413, #418       |
| Wired to its deployed origin, linked from the console, a stable `Thumbnail` before images arrive                             | #419, #420, #421 |
| Page views counted on the same terms as the blog and the console                                                             | #423, #424       |
| The glossary, and why a cached test cannot answer for the confinement guard                                                  | #409, #412       |
| A UI fix — `ds-table`'s card layout                                                                                          | #410             |
| `apps/blog` gets a `robots.txt` naming its sitemap                                                                           | #425             |
| `report.html` retired — the console renders every report itself now                                                          | #426             |
| Phase 5 board item: the console says what a run is, what A/B mean, and what a verdict means                                  | #427             |

The deployed console's sample mode was already a real demo — PR [#242](https://github.com/climaa/acceptance-gate/pull/242)'s regression, seen backwards through the differ. What #427 actually closed was three sentences of narration, plus a worked overlap/margin example and a link to one representative Sandcastle-authored PR ([#426](https://github.com/climaa/acceptance-gate/pull/426)) in the README, as the evidence the README had promised without pointing at an instance of it.

### Ten manifests, not nine

`apps/manual` is new this cycle. The reason for lockstep is the one 1.0.0 stated and every release since has kept: nothing publishes to npm, every workspace is private, so the version is a coherence marker rather than a distribution fact. Every internal dependency is `workspace:*`, so `pnpm-lock.yaml` is unaffected and `--frozen-lockfile` still resolves.

### The index, measured rather than adjusted

`PROJECT_INDEX.md` was stamped 2026-08-28 and had already drifted, in both directions and by omission:

| Claim                                   | Corrected to                                                     |
| --------------------------------------- | ---------------------------------------------------------------- |
| `apps/manual`                           | missing entirely → **6 files / 69 tests**, three published pages |
| `packages/ui` 34 / 492, 27 components   | 35 / **512**, **28** components (`StepList`, the sixth molecule) |
| `apps/blog` 18 / 371                    | 18 / **378** (375 passed, 3 skipped)                             |
| `packages/visual-diff` 11 / 334         | **10 / 327** (`report-html.mjs` and its test file are gone)      |
| `apps/storybook` 5 / 125, 18 docs pages | 5 / **128**, **19** docs pages                                   |

`apps/visual-diff-ui` (53/829) and the orchestrator's own suite (39/654) had not drifted. README's own status table carried the same omission — no `apps/manual` row — corrected alongside it.

### One known gap, carried forward rather than hidden

Phase 5's design-board update did not land this cycle: the pencil MCP could not see an open file this session, so `designs/acceptance-gate.pen`'s Board 04 was not updated before the console copy in #427. Reconciling the board with that copy is a follow-up.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.2.0...v1.3.0

## v1.2.0 — the apps report their own errors

_Released 2026-08-28._

Ten PRs since [v1.1.0](https://github.com/climaa/acceptance-gate/releases/tag/v1.1.0) (#394 → #407), telling one story: **both apps went from swallowing production errors to reporting them.**

### What earns the minor

| Layer                                                                                    | PRs              |
| ---------------------------------------------------------------------------------------- | ---------------- |
| The error boundaries neither app had                                                     | #400             |
| `@gate/logger` — silent in production, `error()` always forwards to a pluggable reporter | #402             |
| The boundaries become its first call sites                                               | #405             |
| The Bugsink adapter behind `@gate/logger/bugsink`                                        | #406             |
| Page views on the production deployment only                                             | #394, #397, #398 |
| The 404 a streamed cache miss cannot set                                                 | #399             |
| `next-env.d.ts` untracked                                                                | #401             |
| The written half — the post, plus Error Tracking / Logging / Web Analytics               | #407             |

The tracker is **live, not dormant**: the DSN lives in Vercel's project settings, and `.env.example` ships both variables empty on purpose, so local runs, CI and the sandbox stay indifferent to the wiring. The story is written up in [The research said GlitchTip. The decision was Bugsink.](https://acceptance-gate-blog.vercel.app/blog/the-research-said-glitchtip), with the runbook in [Error Tracking](https://acceptance-gate-storybook.vercel.app/index.html?path=/docs/docs-devops-error-tracking--docs).

### Nine manifests, not eight

`packages/logger` is new this cycle. The reason for lockstep is the one 1.0.0 stated: nothing publishes to npm, every workspace is private, so the version is a coherence marker rather than a distribution fact. Every internal dependency is `workspace:*`, so `pnpm-lock.yaml` is unaffected and `--frozen-lockfile` still resolves.

### The one code change: `.fallow/churn.bin` untracked

Cutting the tag is what made the case for it. It is fallow's churn cache, rewritten as a side effect of `fallow health` — which is **`pnpm health:check`, one of the eight required gate jobs**. The tracked copy was therefore dirtied by every local gate run and by every agent that ran the gate before staging, and it entered the history as a side effect of PRs about something else. Two of those raced in #405/#406: the first merged, the second went `CONFLICTING` with auto-merge armed and stranded after the orchestrator had exited, and a binary conflict needs a human.

Nothing reads the committed copy — every run regenerates it from git history — so, exactly as with `next-env.d.ts` in #401, there was no correct value to commit.

### The index, measured rather than adjusted

| Claim                          | Corrected to                                 |
| ------------------------------ | -------------------------------------------- |
| `apps/blog` 18 / 359           | 18 / **371** (3 skipped, one per draft post) |
| `apps/visual-diff-ui` 53 / 825 | 53 / **829**                                 |
| `apps/storybook` 5 / 121       | 5 / **125**                                  |
| 42 acceptance scenarios        | **44**                                       |
| a one-scenario local lane      | **2**                                        |
| Storybook 16 docs pages        | **18**                                       |

`EXPECTED_SCENARIOS` and `EXPECTED_LOCAL_SCENARIOS` already said 44 and 2 — the same drift as last release, so both lines now name the constant that has to agree.

**Full changelog:** https://github.com/climaa/acceptance-gate/compare/v1.1.0...v1.2.0

## v1.1.0 — the visual-diff console is stable

_Released 2026-08-27._

**The console is the product now.** v1.0.0 drew a line under the MVP — the design system, the blog, the Storybook, the acceptance suite, the differ and the orchestrator. This tag is about the surface that reviews what the differ produces: `apps/visual-diff-ui` has taken 65 of the 93 commits since, and it has stopped moving.

Nothing here publishes to npm — every workspace is still `private: true` — so the version remains a coherence marker rather than a distribution fact. All eight manifests carry 1.1.0, not eight numbers that drift.

### What changed

**[The visual-diff console](https://acceptance-gate-visual-diff-ui.vercel.app).** 17 `feat`, 20 `fix`, 10 `refactor`. The job system grew a lock, a streaming log, a dismissable current job and guarded mutations; the report grew tier sections, a review loop, an accessibility treatment that leads rather than trails, and a three-up viewer behind a comparison modal. Client-side JSON now parses against the same zod schemas the server answers with (#385), the four routes share one mutation guard and one containment check instead of four apiece (#358, #359), and the compare ask carries a counter so a repeat press from another tab still lands (#389).

**The accept tab is gone** (#356). It spawned `promote`, which writes a gitignored `__baselines__` that no CI job reads — a review gesture that looked like it accepted a baseline and accepted nothing. Accepting now happens where it always really happened: the `accept-baselines` workflow a person dispatches, or `accept` in the pinned container. `ModeTabs` is two modes, `capture` and `compare`, and says why in its own header.

**The accept loop closed** (#330) — the Docker wrapper, `accept-baselines.yml` and the nightly determinism job that `compare.mjs`'s `STRICT_ENV` was built for. That was the last of Wave 4's tail.

**`packages/ui` gained the eight components the console needed** — TriStateCheckbox, SegmentedControl, BucketChip, Thumbnail, Dialog with its bottom-sheet variant, Table, and the rest — taking the system to 27 in four tiers, still token-only, still layered by `eslint-plugin-boundaries`.

### By the numbers

- **150 test files / 2,690 tests** — 790 console, 654 orchestrator, 490 ui, 334 visual-diff, 307 blog, 115 storybook
- **42 Gherkin scenarios** blocking in `gate.needs`, plus a one-scenario local lane that never runs in CI
- **158 committed visual baselines**, up from 106, still captured in a pinned container
- **72 of the 94 commits** since v1.0.0 carry a model co-author trailer — 236 of 284 all-time
- 94 pull requests merged, 32 issues closed

### The tag found its own bug

The first CI run of the release PR went red on a diff of version strings and markdown. `GET /api/env` reached `dockerAvailable()`, which blocks on `docker info` for up to three seconds, inside a unit suite whose timeout is five — latent since the endpoint was written, invisible on any laptop with a daemon running, and three of that block's four tests were equally exposed. `lib/docker.ts` had already declared the seam that prevents it; the suite had never set it (#396).

It is in these notes rather than quietly squashed into them because it is the argument this repo makes: a gate that only ever runs where the author sits is not a gate.

### Known issues

Both are upstream, both are labelled and blocked, and neither has a workaround worth taking:

- **[#68](https://github.com/climaa/acceptance-gate/issues/68)** — ESLint 10 is unreachable: `eslint-config-next@16` breaks on it, two blockers deep.
- **[#47](https://github.com/climaa/acceptance-gate/issues/47)** — TypeScript 7 blocked: Next cannot resolve tsconfig paths under the native compiler.

[#264](https://github.com/climaa/acceptance-gate/issues/264), the orchestrator's zero-diff-PR bug that led v1.0.0's known issues, is closed.

### What's next

The [project board](https://github.com/users/climaa/projects/1) is still the live, story-pointed roadmap. Wave 5's remaining work is three items, all verified still open at this tag rather than assumed: `ds-table`'s card layout has not taken #302's measured `auto-fit` grid, the runner suite's confinement guard can still be answered by a turbo cache replay, and `.fallow/churn.bin` is tracked with nothing ignoring it.

## v1.0.0 — the MVP is complete

_Released 2026-08-14._

**The MVP is complete.** Every piece the repo set out to build is in and running against
itself: the design system, the blog that consumes it, the Storybook that publishes it, the
acceptance suite, the visual differ, and the autonomous orchestrator that merges work
through all of them. This tag is the line under that.

Work continues in public — the [project board](https://github.com/users/climaa/projects/1)
is the live, story-pointed roadmap, and the place to watch what happens next.

First tagged release. Nothing here publishes to npm — every workspace is `private: true`,
so the version is a coherence marker rather than a distribution fact: the repo is the
product, and it carries one version across all seven manifests.

### What this is

A public portfolio monorepo where every pull request — including the ones that build the
repo itself — walks through the same gate:

```text
lint · typecheck · build · test · format · health · sandcastle · e2e  (parallel)  →  gate
```

`gate` is the only required status check, so a new job joins `gate.needs` rather than
anyone editing branch protection. The ruleset itself is committed as JSON
(`.github/rulesets/main.json`): PR required, squash-only, no bypass actors.

`visual-diff` is the one deliberate exception. It runs on every PR, posts a sticky report
comment, and fails its own job loudly on a real diff — but it never joins `gate.needs`. A
numeric pixel threshold stops being a safety net once change volume is high, and approving
a baseline has to cost the same as reviewing a code diff: a person, in the PR.

### What's in it

| Surface                                                   |                                                                                                                                                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`.sandcastle/`](.sandcastle/)                            | The autonomous orchestrator — plans, implements in a Docker sandbox, reviews with a second agent, opens a PR, squash-merges once `gate` is green. 27 modules, guarded by its own hermetic suite. |
| [blog](https://acceptance-gate-blog.vercel.app)           | Next.js 16 App Router + MDX — posts, tags, RSS, sitemap, OG images, Cache Components and Partial Prefetching enabled.                                                                            |
| [Storybook](https://acceptance-gate-storybook.vercel.app) | Every component rendered in isolation, plus the docs pages that describe the system: System Design, Atomic Design, QA, DevOps, Skills.                                                           |
| `packages/ui`                                             | The design system — all 19 components of the normative inventory in four tiers, token-only styling, layering enforced by `eslint-plugin-boundaries`.                                             |
| `packages/visual-diff`                                    | The self-built visual-regression CLI: Playwright capture, pixelmatch compare, axe scan per shot, self-contained HTML report. No SaaS.                                                            |
| `apps/e2e`                                                | playwright-bdd acceptance suite. `.feature` files are product requirements and are never edited to make a test pass.                                                                             |

### By the numbers

- **86 test files / 1,613 tests** — 629 orchestrator, 308 ui, 286 blog, 291 visual-diff, 99 storybook
- **9 Gherkin scenarios** across smoke, blog and axe accessibility, blocking in `gate.needs`
- **106 committed visual baselines**, captured in a pinned container so a font-hinting
  difference between a laptop and CI can never read as a UI change
- **163 of 189 commits** on `main` carry a model co-author trailer
- 161 merged pull requests, 91 closed issues

### Known issues

- **[#264](https://github.com/climaa/acceptance-gate/issues/264)** — the orchestrator's
  merge phase can open a zero-diff PR that still carries `Closes #<ID>`, which auto-closed
  a still-blocked issue once. The `sandcastle-noop-issues` protection exists at
  classification time but is bypassed once a branch reaches the merge prompt with a real
  PR. Open, labelled `bug`, and queued as the first work after this tag.

### What's next

The [project board](https://github.com/users/climaa/projects/1) carries the roadmap past
this tag — Backlog → In Progress → Done, story-pointed, burn-up per wave. It is a window
onto the pipeline, never a control surface: the work still arrives as issues, and the
issues still walk the gate.

### Not in scope yet

TypeScript 7 ([#47](https://github.com/climaa/acceptance-gate/issues/47)) and ESLint 10
([#68](https://github.com/climaa/acceptance-gate/issues/68)) are both blocked upstream and
tracked as such — Dependabot ignores those majors on purpose rather than opening a PR that
cannot pass.
