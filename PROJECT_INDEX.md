# Project Index: acceptance-gate

Version 1.24.0 · generated 2026-12-30 (regenerate with `/sc:index-repo` — a stale date here
means the index needs a refresh)

## 📁 Project Structure

```
.sandcastle/           the autonomous orchestrator (public, self-tested)
  main.mts             serial issue loop: plan → implement → review → merge
  sandcastle-*.mts     41 modules: config · agent profiles · model overrides · lifecycle ·
                       merge · merge branch-line · additive merge · run-issue ·
                       stranded-branches · worktree safety · worktree sandbox ·
                       build-verify · docker preflight · git · git-parse · git-probe ·
                       guard-phase · image freshness · issue-criteria · list-criteria ·
                       tick-criteria · issue-pipeline · issue-ref · main receipt ·
                       no-op issues · plan-eligibility · plan-parse · pr-queue (+ gh) ·
                       push hold · push log · open PRs · stale checkout · rescue skip ·
                       orchestrator loop · sandbox hooks · env allowlist ·
                       host integrity · turbo cache · variables · orchestrator
  agent-docs/          the four phase prompts + CODING_STANDARDS.md
  __tests__/           85 hermetic vitest files guarding the contracts; the suite that runs
                       them also runs `scripts/`'s 44 and the pixel-perfect skill's one
apps/
  blog/                Next.js 16 App Router + MDX (English) — index (paged four posts
                       at a time, each page at its own address), post, tag, about,
                       changelog (the GitHub releases, fetched at build time, each with
                       its own giscus conversation), RSS, sitemap, robots.txt, OG
                       images; Cache Components + Partial Prefetching on;
                       web analytics on the production deployment only; Bugsink error
                       reporting live in both realms on the production deployment,
                       inert anywhere the DSN is unset
  storybook/           Storybook 10 + nextjs-vite — 88 story files, 22 docs pages
  e2e/                 playwright-bdd — 111 acceptance scenarios across the blog,
                       two seeded visual-diff worlds (:3200/:3201) and census
                       (:3202), plus a two-scenario
                       local lane that runs against your own tree
  visual-diff-ui/      Next.js 16 console over the differ — reads its served repository
                       through one resolver, `lib/served-repo.ts`'s `servedRepo()`
                       (this checkout, or the one `VISUAL_DIFF_SERVED_ROOT` names),
                       and that repository's boards, labels and tier → board map
                       from its root `visual-diff.config.json`, checked at build by
                       `scripts/served-config.mjs` and inlined as `VISUAL_DIFF_CONFIG`
                       for `lib/served-config.ts`; the board list is the designs
                       route's allowlist — zod-validated read path,
                       locked job runner + guarded mutations, sample fixtures,
                       the dashboard's sets/reports/history tables — a report row
                       carries its bucket chips, each opening the report filtered
                       to it, and a set repeating an older set's sha is marked
                       `same sha` — the run
                       panel with its live log, current job and accept gate,
                       the report's tier sections, review loop and a11y
                       treatment, the three-up viewer and comparison modal, the
                       set viewer at `/set/[label]` — every screenshot grouped by
                       story under its tier, at its own ratio, behind a pinned
                       theme/viewport filter bar that hydrates nothing;
                       a comparison is a link you can send, read beside its
                       design board with the token ledger's spacing readings
                       named in design-token terms; a set's screenshot opens in
                       a shot view on its story's tile of the board — synced,
                       cropped, overlaid (with a difference blend and a layer
                       nudge) and magnified through PanZoom; the overlay's
                       settings, a filtered set and a compare pair are links,
                       and a report can be deleted from its own page;
                       every browser request bounded at 30 s (`lib/network.ts`), so
                       a stalled link fails with a sentence instead of hanging;
                       web analytics on the production deployment only; Bugsink error
                       reporting live in both realms on the production deployment,
                       inert anywhere the DSN is unset
  manual/              Next.js 16 — the console's end-user manual, tours first: `/`
                       is the cover, one tour card above the reference pages;
                       `/start` reads the five-step tour, each step a still with
                       numbered callouts over the scenario that checks it at merge,
                       and plays it on a press (`lib/playback.ts`, `?step=n` in the
                       address, captions on, no sound); three reference pages
                       (console, report, sample) parsed at build time from the
                       acceptance suite's own `.feature` files, so a scenario added
                       or deleted flows straight to the published page rather than
                       drifting from it; `pnpm manual:stills` runs the `docs` lane
                       (`apps/e2e/playwright.docs.config.ts`, never in CI) to take
                       the stills a person reviews and commits, and
                       `pnpm manual:narrate` asks a local VoiceStudio for clips kept
                       outside the repository; page views tracked on the same terms
                       as the blog and the console; Bugsink error reporting in both
                       realms, to a project of its own, inert anywhere the DSN is unset
  census/              the repository's census: the measurement
                       schema, its validator and the gap rules (`lib/`), and
                       a page per dimension at `/dimension/<dimension>`, the
                       home kept to that dimension's own figures and cards
                       (`lib/dimension-view.ts`; Code's adds the tests by kind,
                       unit, integration and end to end, which the measure step
                       splits per test file, `lib/collect/test-kinds.ts`), and each of
                       those pages again per category at `/category/<category>` and
                       `/dimension/<dimension>/category/<category>`, rebuilt from that
                       category's workspaces alone (`lib/category-view.ts`), under a
                       filter band that stays in view; `pnpm census:measure`, which runs every suite, fallow and
                       the Storybook build and writes the two files the pages
                       read (`--root` measures another checkout from its
                       `census.config.json`, and `CENSUS_DATA_DIR` shows that
                       measurement beside the committed one; a loading
                       placeholder in an app's `lib/loading-skeletons.tsx`
                       owes no story, `lib/collect/visual.ts`), and reads how
                       far each page of a served app shifts while its responses
                       arrive late (`serve.json` says which apps and how,
                       `scripts/layout-shift-stage.mjs` runs it,
                       `lib/layout-shift.ts` decides what a figure comes to and
                       a workspace page's Layout shift card draws it), and
                       `pnpm census:discover --root <checkout> --out <dir>`,
                       which reads a repository this one does not own from its
                       tracked files alone and writes `<dir>/discovery.json`
                       (`census:measure --config <dir>/discovery.json --level 1`
                       then measures it running only git and the pinned fallow,
                       and radon, complexipy and vulture through `uvx` for a
                       Python workspace (`lib/collect/python-health.ts`, no
                       score): Health and route states, Code and Visual unmeasured;
                       `pnpm census:report --data <dir> --verdict <file.md>
                       --out <file.md>` lays it out around a verdict a person
                       wrote, priorities by theme and never a score, and the
                       verdict, its limits and the report live outside this
                       repository, which refuses either path inside it);
                       the Next app's shell, its home and one page per
                       workspace (port 3510), validating both files at build;
                       deployed to census.carloslima.dev with a sitemap,
                       robots.txt and an OG card, page views tracked on the same
                       terms as the blog and the console; Bugsink error reporting in
                       both realms, to a project of its own, inert anywhere the DSN is
                       unset
packages/
  e2e-kit/             what every acceptance suite of the family shares: the header and
                       axe steps, the link-preview steps, the analytics guard and
                       the suite-integrity checks; `apps/e2e` extends its `test`
                       and keeps the features, pages and steps of its own products
  manual-kit/          what a manual decides for any product: the Gherkin parse,
                       the tour's shapes, its six refusals (`validateProduct`), the
                       pinned-inventory guards and the stills manifest's checks —
                       pure, reading no file; `apps/manual` hands it its sources
  next-kit/            what every Next app wires the same way: the page-view beacon,
                       the server half of the error reporter, the release tags, and
                       the checks each app's suite runs over its own files
  logger/              the shared error/warn/info logger: silent in production, and
                       `error()` always forwards to a reporter — with the Bugsink
                       adapter behind `@gate/logger/bugsink`, inert until a DSN exists
  storybook-kit/       what every repository's Storybook shares: its config, preview and
                       build, the analytics and link-preview head, the docs components
                       and the checks `apps/storybook` runs over its own files
  ui/                  design system: the 25 components every project of the family uses, in
                       3 tiers (17 atoms · 3 molecules · 5 organisms), and the
                       rules a token sheet keeps (`tokenContract`); every one
                       storied but Stack, the layout primitive with nothing of
                       its own to capture
  ui-extend/           what only this repository draws: tokens.css, the faces and 42
                       components in 4 tiers (7 atoms · 28 molecules · 5 organisms ·
                       2 templates)
  visual-diff/         the self-built visual-regression CLI + 588 committed baselines;
                       a console capture records a token ledger beside every
                       screenshot, each spacing reading classified against the
                       design-token scale
  tsconfig/            shared TS configs
designs/               <stem>.pen per board (Pencil source) + exports/*.png + template/
scripts/               gate/ (the gate, run by `.husky/pre-push`) · complexity-gate.mjs
                       (the health gate) · index-integrity.mjs (this file, checked
                       against the repo it describes) · board-scale-integrity.mjs
                       (the boards check, one module per rule in board-integrity/) ·
                       apply-ruleset.mjs · pen/ (board export, tiles, and
                       `pnpm boards:sync`, which copies foundations' variables
                       into every board)
.claude/skills/        six committed agent skills: four Next.js ones,
                       pixel-perfect-session and ui-ux-pro-max (+ PROVENANCE.md)
.github/               pr.yml (the gate's checks on GitHub; `gate` is required) · changelog-deploy.yml + changelog-check.yml
                       (the release → /changelog edge, and the alarm that reads the
                       deployed page back) · dependabot.yml · auto-merge · rulesets/ ·
                       CODEOWNERS · SECURITY.md · issue and PR templates
```

## 🚀 Entry Points

- Pipeline: `pnpm sandcastle` → `.sandcastle/main.mts` (dispatch: open issues by repo owner)
- Blog: `pnpm dev` → `apps/blog` on :3000
- Storybook: `pnpm --filter @gate/storybook dev` on :6006
- Visual-diff console: `pnpm --filter @gate/visual-diff-ui dev` on :3300 — points `VISUAL_DIFF_DATA_DIR` at a gitignored `.visual-diff/` at the repo root and seeds it, so a local console is live rather than in sample mode. `capture`/`run` build Storybook on the host, then run the differ inside the pinned container (`lib/docker.ts` + `scripts/capture-set.mjs`), so **Docker must be running** — the panel says so and disables the button when it is not. Jobs are refused off localhost (`lib/local.ts`, and again in `POST /api/jobs`); `next start` sets no variable, so an instance without one serves the committed sample data
- Acceptance suite: `pnpm turbo run e2e` (builds the blog, the visual-diff console and census first, seeds the two visual-diff worlds, then runs the scenarios)
- Manual: `pnpm --filter @gate/manual dev` on :3400
- Census: `pnpm --filter @gate/census dev` on :3510
- Served visual-diff consoles: `~/census-consoles.sh` (on the owner's machine, outside the repo) starts one `next dev` per repository whose `origin/main` has a root `visual-diff.config.json`, all from this repo's census worktree (`~/.census-morning/worktrees/acceptance-gate/apps/visual-diff-ui`), with `VISUAL_DIFF_SERVED_ROOT`/`_DIST_DIR`/`_DATA_DIR`/`_LOCK_DIR` per repository, on its census port + 10. Served today: acceptance-gate :3520, pension-imss :3526 (pilot). See README, _This console serves other repositories' consoles too_
- Visual diff: `pnpm visual-diff` / `pnpm visual-diff:accept`
- Gate: `pnpm gate` (`scripts/gate/`), run by `.husky/pre-push` before every push, or ahead of the connection by `pnpm push` (`scripts/gate/push.mjs`), which then pushes; `pnpm gate --tier full` adds visual-diff in the pinned container. Its `crap` check (`scripts/crap-gate.mjs`) fails a function at CRAP 30 or more unless `scripts/gate/crap-frozen.json` lists it, a list that only shrinks (2 entries). `pr.yml` runs the same checks on GitHub for every PR and push to `main`, with visual-diff informational; `main` requires its `gate` job
- Orchestrator tests: `pnpm test:sandcastle` → `vitest.sandcastle.config.mts`

## 📦 Core Modules

- **`.sandcastle/sandcastle-config.mts`** — constants: `BASE_BRANCH=main`, `gh` preflight, turbo credentials read from the repo-root `.env` only (never `process.env`), with the expected team derived from `.turbo/config.json` → mismatch or missing link disables the cache
- **`.sandcastle/sandcastle-model-overrides.mts`** — `sc:<role>:<model|effort:*>` label grammar; resolution `PROFILES < SC_* env < issue label`
- **`.sandcastle/sandcastle-merge.mts`** — squash auto-merge flow; ~20-min poll window
- **`.sandcastle/sandcastle-noop-issues.mts`** — a "nothing to do" outcome comments and stops; it deliberately never closes the issue, because that would hide a misread task
- **`packages/ui-extend/src/tokens.css`** — the single visual source of truth; light = parchment/terracotta, dark = terminal lime; theme switch is `[data-theme]`, never `prefers-color-scheme`
- **`packages/visual-diff/src/policy.mjs`** — the one literal: tiers, themes, viewports, capture modes and the pinned `HOST` fingerprint, consumed identically by capture, Storybook's preview decorator and the layering lint; the same in every repository of the family
- **`packages/visual-diff/src/project.mjs`** — what this repository alone answers: its screens apps, locales, Storybooks, baseline budgets and pixel threshold
- **`apps/blog/lib/posts.ts`** — MDX read, Zod-validated frontmatter, reading time
- **`scripts/complexity-gate.mjs`** — cognitive-complexity ceiling of 20 per function; workspace mode for turbo, `--scope` mode for `.sandcastle/`
- `scripts/vitest-control-scan.mjs` — `health:check` step: no `.skip`/`.todo`/`.only`/`.skipIf`/`.runIf` Vitest call in a unit test without a same-line `// reason:`
- `scripts/token-names.mjs` — `health:check` step: every name an app's sheet reads through `var()` with no fallback is declared by `tokens.css`, a sheet or a component of `packages/ui` or `packages/ui-extend`, a sheet of the same app, or that app's code
- `scripts/release-age.mjs` — `health:check` step: `pnpm-workspace.yaml` writes `minimumReleaseAge` at 4320 or more (three days; pnpm 11's default is 1440)
- `scripts/core-sync.mjs` — run by hand after a port and at a release: which files of the core packages, `scripts/`, `.sandcastle/` and the pixel perfect skill differ in each child project, scope aside, but for the few each repository states for itself. In no gate, because CI cannot read the children
- `scripts/gate/core-lock.mjs` — the shared check `core-lock`, run in a child and omitted here: no core file differs from `scripts/gate/core-lock.json`, this repository's commit and a hash per file. Offline. `--write <parent checkout>` ends a port. Which files are core is `scripts/gate/core-files.mjs`, which `core-sync.mjs` reads too
- `scripts/vitest-timeout-scan.mjs` — `health:check` step: every `vitest.config.*` (and the root's `vitest.sandcastle.config.mts`) imports the preset from `vitest.shared.mjs` and writes no `testTimeout`/`hookTimeout` below its 20 s floor

## 🔧 Configuration

- `turbo.json` — `build`/`lint`/`typecheck`/`test` (+`dependsOn: ["^build"]`), `e2e` (dependsOn `@gate/blog#build`, `@gate/visual-diff-ui#build` and `@gate/census#build`, uncached), `health` (whose `inputs` include `$TURBO_ROOT$/scripts/complexity-gate.mjs`, so editing the gate script busts every cached result), `dev`, `clean`. `build.env` is `VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA`, `VERCEL_OBSERVABILITY_CLIENT_CONFIG`, `NEXT_PUBLIC_BUGSINK_DSN`, `BLOG_RELEASES_FIXTURE` and `GITHUB_TOKEN` — the values a build reads, so a fixture build and a real one never share a cache entry. `BUGSINK_DSN` is deliberately absent: the server reads it per request, so changing it must not invalidate a build
- `vitest.shared.mjs` — the vitest preset every config extends with `mergeConfig`: `testTimeout` and `hookTimeout` at 20 s, a floor a workspace may raise and never lower. Named in the `test` tasks' turbo `inputs`, so editing it re-runs every suite. The gate's `test` check runs at `--concurrency=50%` of the logical processors, or the exported `TURBO_CONCURRENCY`
- `pnpm-workspace.yaml` — apps/* + packages/*; `allowBuilds` for sharp, unrs-resolver; `minimumReleaseAge: 4320`, so a dependency bump must name a version at least three days old
- `package.json` — pnpm 11.20.0 pinned (sha512), Node `>=22.22.2 <23`, turbo ^2.11.17. `@types/node` is deliberately held on the `^22` line: it describes the runtime `engines` pins and `.sandcastle/Dockerfile` (`node:22-bookworm`) runs, so a newer major would type built-ins that do not exist here. It moves when the runtime moves, not when `ncu` says so
- `.github/rulesets/main.json` — the branch ruleset as committed JSON: PR required, squash-only, `gate` the sole required status check, no bypass actors. Between #580 (19 Oct 2026) and 25 Nov 2026 the applied ruleset required no status check; `node scripts/apply-ruleset.mjs` says whether the two match now
- `.gitattributes` — `designs/*.pen` binary
- Exact pins that are never bot-bumped: `@playwright/test` and `playwright` at `1.62.1`, matched to the `mcr.microsoft.com/playwright:v1.62.1-noble` capture container

## 📚 Documentation

- `README.md` — thesis, status table, the autonomous loop
- `AGENTS.md` — the routing table agents read first
- `RELEASING.md` — the seventeen manifests, the index/README refresh that belongs in the same PR, and the four-part shape every release body has carried since 1.0.0
- `.sandcastle/agent-docs/CODING_STANDARDS.md` — the review contract (testing conventions, scope discipline)
- `apps/storybook/src/docs/` — the published written half: System Design, Atomic Design, QA, DevOps, Skills
- `packages/visual-diff/README.md` — capture matrix, determinism controls, exit codes, and why the job never joins `gate.needs`
- `apps/e2e/README.md` — the three-layer split, the tag→project matrix and the two visual-diff worlds
- `designs/exports/` — one PNG per board (`designs/STANDARD.md`): `00-foundations`, the tier boards `01-atoms`–`04-templates` and `05-screens` (normative inventory, one tile per story, each with a `.tiles.json` keyed by variant key; each app with screen stories draws them on its own `05-screens-<app>` board, paged by height: the console's on `05-screens-visual-diff-ui-1`–`-5`, census's on `05-screens-census-1`–`-13`, the blog's on `05-screens-blog-1`–`-2`, the manual's on `05-screens-manual-1`–`-2`, the Storybook's on `05-screens-storybook-1`), `05-pages`, `06-flows-decisions`, `x-console-components`, `x-visual-diff-pages` (console `/` and `/report/[id]`)

## 🧪 Tests

- Orchestrator hermetic suite (`pnpm test:sandcastle`): 130 files / 2072 tests, 85 of them the orchestrator's, 44 `scripts/`'s and one the pixel-perfect-session skill's (prompt contracts, merge flow, override grammar, worktree safety, provenance guard)
- Workspace suites, all in the `test` gate job: `packages/ui` 33 files / 552 tests, 2 of them expected to fail, and `packages/ui-extend` 47 / 872 (70% coverage floor each), `apps/blog` 41 / 798 (795 passed, 3 skipped — one per draft post), `packages/visual-diff` 17 / 623, `packages/storybook-kit` 11 / 178, `apps/storybook` 5 / 412, `apps/visual-diff-ui` 114 / 1791, 1 skipped until the corpus is built, plus its `pixel` project 1 / 6, `packages/logger` 3 / 47, `apps/manual` 30 / 318, `packages/manual-kit` 5 / 68, `packages/links` 1 / 10, `packages/next-kit` 3 / 7, `packages/e2e-kit` 5 / 70 (the analytics guard, the suite-integrity checks, the link previews), `apps/e2e` 6 / 126 (what each lane hands those checks, the visual-diff seed's logic and the `docs` lane's stills), `apps/census` 148 / 2723
- Coverage floors, statements/branches/functions/lines, each set about two points under what its suite measured: `apps/blog` 74/68/71/77, `apps/census` 73/74/77/73, `apps/e2e` 92/90/95/92 (its `scripts/` and `support/` only), `apps/manual` 88/87/83/88, `apps/storybook` 98/98/98/98, `packages/storybook-kit` 97/93/98/98, `apps/visual-diff-ui` 95/89/94/96, `packages/e2e-kit` 98/94/98/98, `packages/links` 98/98/98/98, `packages/logger` 96/94/98/96, `packages/manual-kit` 98/95/98/98, `packages/next-kit` 98/95/98/98, `packages/visual-diff` 96/91/96/96, `scripts/` 90/86/91/91, `.sandcastle/` 95/92/95/96; the pixel-perfect-session script has one too
- `apps/e2e`: 111 acceptance scenarios (208 tests), 25 of them the smoke lane a push runs, across smoke, blog, the changelog's release conversations, /about, axe a11y, the visual-diff console, sample mode, the report and its accessibility treatment, census, the manual's tour and Storybook's theme address — in `gate.needs`, blocking. `EXPECTED_SCENARIOS` in `apps/e2e/scripts/suite-integrity.mjs` is the count that must agree. A second lane, `features/local/`, is two scenarios that write to your own tree and clean up after themselves — one captures, compares, reviews and accepts against your `.visual-diff`, the other proves the dev server reflects `apps/blog/content/posts` as it is, which no built app can claim (`EXPECTED_LOCAL_SCENARIOS`). It refuses to run under `CI` and gates nothing. A third, the `docs` lane (`playwright.docs.config.ts`), holds no scenario: it takes the manual's stills for `pnpm manual:stills`, refuses `CI` too, and is in no gate list
- `packages/visual-diff`: 588 committed baselines; the capture/compare job runs on every PR but is deliberately never in `gate.needs` (see `packages/visual-diff/README.md#ci-status`)

## 🔗 Key Dependencies

- `@ai-hero/sandcastle` 0.20.0 — sandbox engine under `.sandcastle/`
- `next` ^16.5.3 / `react` ^19.3.1 — blog, storybook, the console, the manual and census
- `three` 0.188.0 / `detect-gpu` 5.0.70 (exact) — census's pyramid scene
- `storybook` 10 with `nextjs-vite` — the visual single source of truth
- `dotenv` 18 — its own CLI wraps every root turbo script (`dotenv run -q --override --`); `dotenv-cli` is gone, because the two install one command
- `playwright` 1.62.1 (exact) — acceptance suite and pixel capture
- `turbo` ^2.11.17 — task graph + remote cache (team-ID-scoped)

## 🧒 Child projects

Private repositories seeded from this one. Each carries its own copy of the
shared tooling under its own package scope — the visual-diff console
(`apps/visual-diff-ui`), the differ (`packages/visual-diff`), the orchestrator
(`.sandcastle/`) and `packages/ui` — next to an `apps/web` of its
own. Their gate is a Husky `pre-push` hook, not Actions.

| Repository               | Scope           |
| ------------------------ | --------------- |
| `climaa/mape-tournament` | `@mape/*`       |
| `climaa/portafolio`      | `@portafolio/*` |
| `climaa/trucutru`        | `@trucutru/*`   |
| `climaa/jardinero-gerad` | `@grm/*`        |
| `climaa/torn`            | `@torn/*`       |
| `climaa/pension-imss`    | `@pension/*`    |

A change to that shared tooling here is ported to every child, one PR each, in
the same pass — the copies drift otherwise, and a fix that reaches one console
of five is a fix nobody can count on. A new child is added to this table when it
is seeded, so the next port reaches it.

## 📝 Quick Start

1. `pnpm install`
2. `pnpm lint && pnpm build && pnpm test && pnpm typecheck` — all green from the root
3. `pnpm format:check && pnpm health:check` — the other two `checks` matrix legs
4. `pnpm test:sandcastle` — the orchestrator's own contracts
