# acceptance-gate

[![pr](https://github.com/climaa/acceptance-gate/actions/workflows/pr.yml/badge.svg)](https://github.com/climaa/acceptance-gate/actions/workflows/pr.yml)
[![release](https://img.shields.io/github/v/tag/climaa/acceptance-gate?label=release&sort=semver)](https://github.com/climaa/acceptance-gate/releases)

Live: **[blog](https://blog.carloslima.dev)** — the argument ·
**[Storybook](https://storybook.carloslima.dev)** — the evidence ·
**[visual diff](https://visual-diff-ui.carloslima.dev)** — the tool,
working · **[manual](https://manual.carloslima.dev)** — the tool's
requirements, rendered · **[census](https://census.carloslima.dev)** — what the
tests, stories, scenarios and code health cover ·
**[changelog](https://blog.carloslima.dev/changelog)** — every release, and what it
cost.

**Agents write the code now. This repo checks it, and I decide what it checks.**

The agent writes. The gate checks. I decide what it checks.

A public portfolio monorepo where every change — including the ones the repo's
own agents write — passes the same gate before it reaches GitHub. Since
19 Oct 2026 the gate is local: `.husky/pre-push` runs `pnpm gate`, ten checks
read from one list, [`scripts/gate/manifest.mjs`](scripts/gate/manifest.mjs):

```text
lint · typecheck · build · test · format · health · boards · sandcastle · crap · e2e  →  push
```

One gate runs per machine, across checkouts: a second `pnpm gate`, in this
checkout or another, waits for the first and says once whose turn it is
(`pnpm gate --no-wait` refuses instead), because two at once share e2e ports
and time out each other's suites. The gate is a hook, so a push with `--no-verify` skips it. `pnpm push` runs the same gate before git opens its connection and then pushes: inside the hook, a gate that waits minutes for its turn leaves an SSH connection idle until GitHub closes it, and a green gate then pushes nothing. `pr.yml` runs the
same ten checks on GitHub for every pull request, and `main` requires its `gate`
job, which aggregates them, so a red run there blocks the merge. `visual-diff` is not in the
list above: it needs Docker and several minutes, so it runs as
`pnpm gate --tier full` before a change to `packages/ui` or the baselines
merges, and as an informational job in `pr.yml`. It never accepts a baseline by
itself — a person reads the changed screenshots and commits the new baselines, the same as reviewing a code diff,
rather than a numeric threshold silently blocking (or silently passing) a
change. See
[`packages/visual-diff/README.md`](packages/visual-diff/README.md#ci-status)
and the reasoning in
[this post](apps/blog/content/posts/visual-regression-with-agents.mdx).

Take a real row from the console's own sample report (deep-dived in
[`apps/visual-diff-ui/fixtures/README.md`](apps/visual-diff-ui/fixtures/README.md)):
`atoms__desktop__dark__atoms-prose--default` diffs by **65,944 pixels**. Only
**16,024** of those come from pixel-comparing the shots' shared region — the
other **49,920** is pure margin, counted by arithmetic where the box's size
changed between shots (`1248×469 → 1248×429`), never pixel-compared at all. The
two are summed for the verdict but sorted separately for review, so a story
that simply changed size never outranks a genuine few-hundred-pixel repaint —
see [_Comparing two shots_](packages/visual-diff/README.md#comparing-two-shots)
for the full mechanism and the allowance that clears this row as `changed`
rather than noise.

And the part that raises the bar: **this repo is built by its own published
agent pipeline.** The autonomous multi-agent orchestrator in
[`.sandcastle/`](.sandcastle/) — which I built and ran across previous
production work — plans, implements, reviews and merges GitHub issues. Each
`sandcastle/issue-*` branch it pushes goes through the same pre-push gate, and
its pull request can merge with no person in the loop. What stays human is the
issue, its criteria, and what the gate checks. The PR history is the evidence:
pipeline merges carry their model co-author trailer in the squashed commit —
see [#426](https://github.com/climaa/acceptance-gate/pull/426) for one, end to
end.

> **Work in progress, in public — deliberately.** The
> [project board](https://github.com/users/climaa/projects/1) is the live,
> story-pointed roadmap; [open issues](https://github.com/climaa/acceptance-gate/issues)
> track in-flight work. Watching this repo means watching the pipeline work.

## What's here, what's coming

| Piece                                                                     | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.sandcastle/` — the orchestrator, with its hermetic test suite           | ✅ committed, public                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `designs/` — the design source of truth + PNG exports                     | ✅ normative component inventory, two theme personalities, thirty-six exported boards including the visual-diff console and census pages                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `apps/blog` — Next.js 16 App Router + MDX, consumes `@gate/ui-extend`     | ✅ [published](https://blog.carloslima.dev) — posts, tags, RSS, sitemap, `robots.txt`, OG images, Cache Components + Partial Prefetching, error boundaries reporting to Bugsink, and `/changelog` — the GitHub releases fetched at build time, each opening its own conversation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `packages/ui` — the shared design system                                  | ✅ 25 components in three tiers, the same in every child project; it states no colour or face of its own, and layering is enforced by `eslint-plugin-boundaries`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `packages/ui-extend` — this repository's own half of it                   | ✅ 42 components in four tiers that the console, the manual, the blog and census needed, with the tokens and the self-hosted faces both halves draw with                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `packages/logger` — the shared logger, and the seam under it              | ✅ silent in production, and `error()` always forwards to a pluggable reporter — with the Bugsink adapter behind `@gate/logger/bugsink`, inert until a DSN exists. Call sites never learn which tracker is behind it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `apps/storybook` — the visual single source of truth                      | ✅ [published](https://storybook.carloslima.dev) — every component rendered in isolation, plus the docs pages that describe the system                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `apps/e2e` — playwright-bdd acceptance suite                              | ✅ its smoke lane (`@smoke`, 25 scenarios) runs on every push and pull request, in the gate — a red one stops the push. Every scenario runs each night and before a release (`pnpm gate --tier full`). Its second lane, `features/local/`, never runs in CI and writes to your own tree — see [the two `:local` scripts](#the-two-local-scripts-capture-promote-and-clean-up-after-themselves)                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `packages/e2e-kit` — what every acceptance suite of the family shares     | ✅ the theme and axe steps, the link-preview steps, the analytics guard and the suite-integrity checks — `apps/e2e` extends its `test`, and keeps the features, pages and steps of its own products                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `packages/storybook-kit` — what every Storybook of the family shares      | ✅ the config, the preview and the build, the docs components, and the checks that hold each repository's stories, routes and docs pages together — `apps/storybook` keeps its docs, its stand-ins and its sidebar order                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `packages/visual-diff` — the self-built visual regression CLI             | ✅ runs in `pnpm gate --tier full`, never accepts a baseline by itself — see [its README](packages/visual-diff/README.md#ci-status)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `apps/visual-diff-ui` — the console that reviews those runs               | ✅ [published](https://visual-diff-ui.carloslima.dev) — the visual-diff review console: sets, reports and history, the run panel with its live log and its two job modes, and the report's tier sections, review loop, accessibility treatment and the three-up viewer behind its comparison modal; the set viewer at `/set/[label]`, where every screenshot in a set is grouped by its story under its tier, drawn at its own ratio and never upscaled or cropped, behind a pinned theme/viewport filter bar that hydrates nothing; a report row carries its bucket chips and a set repeating an older sha is marked `same sha`; every browser request gives up after 30 s rather than hanging on a stalled link; sample mode browses the #242 regression report and ships a sample set to open; error boundaries report to Bugsink like the blog's |
| `apps/manual` — the console's manual, generated from its acceptance suite | ✅ [published](https://manual.carloslima.dev) — tours first: a cover offering one five-step tour of the console, read as a page or played on a press (one callout at a time, captions on, no sound, `?step=n` in the address), each step a still with numbered callouts standing on the acceptance scenario that checks it at merge; under it three reference pages (console, report, sample) parsed from the same `.feature` files the acceptance suite runs, so a scenario added or removed changes the manual in the same commit; the stills taken by `pnpm manual:stills`, a person's run that the gate never makes; error boundaries report to a Bugsink project of its own where its DSN is set; page views tracked on the same terms as the blog and the console                                                                              |
| `packages/manual-kit` — what a manual decides, for any product            | ✅ the Gherkin parse, the tour's shapes and its six refusals, the pinned-inventory guards and the stills manifest's checks — pure functions that read no file, so `apps/manual` hands them its sources and a second product would too                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `packages/next-kit` — what every Next app wires the same way              | ✅ the page-view beacon, the server half of the error reporter and the release tags, with the checks each app's suite runs over its own files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `apps/census` — the repository's census of its own coverage               | ✅ [published](https://census.carloslima.dev) — what this repository's tests, stories, scenarios and code health cover, read from one committed measurement: a home per dimension and one page per workspace, every gap named so it can be filed, and each file's gap copied as the command that closes it; its measurer also reads how far each served app's pages shift while their responses arrive late, a lab worst case and never field data; sitemap, `robots.txt` and an OG card; error boundaries report to a Bugsink project of its own where its DSN is set; page views tracked on the same terms as the blog, the console and the manual                                                                                                                                                                                                 |

## The design system, in one rule

**No component hardcodes a visual value.** Everything resolves through a
custom property in [`packages/ui-extend/src/tokens.css`](packages/ui-extend/src/tokens.css);
dark mode remaps only the semantic roles. The two themes are deliberate
opposite personalities — editorial parchment with terracotta in light,
terminal lime on green-black in dark — so a theme-wiring bug can never hide
as "both themes look the same":

![The atoms board: one tile per story, light beside dark](designs/exports/01-atoms-1.png)

## Quick start

```bash
pnpm install
cp .env.example .env  # turbo remote-cache credentials — see the comments inside
pnpm dev              # blog on :3000
pnpm lint && pnpm typecheck && pnpm build && pnpm test
pnpm format:check && pnpm health:check
pnpm test:sandcastle  # the orchestrator's own hermetic suite
```

Those last three lines run seven of the ten checks above; `pnpm gate` runs
all ten, `boards`, `crap` and `e2e` included, and is what the pre-push hook runs.
`e2e` needs a Chromium download before its first local run — see
[`apps/e2e/README.md`](apps/e2e/README.md).

### The two `:local` scripts capture, promote, and clean up after themselves

```bash
pnpm e2e:ui                          # the acceptance suite, in Playwright UI Mode
pnpm e2e:ui:local                    # ⚠️ NOT its twin — this one writes
pnpm test:local                      # ⚠️ same, headless
```

`e2e:ui` runs `features/acceptance/` against seeded worlds this config builds and
throws away. Nothing you own is involved.

The two `:local` scripts run `features/local/` against **your own tree**, and
both scenarios in that lane write. The first works on your `.visual-diff`: it
captures your whole corpus inside the pinned container, compares it, promotes it,
and then **removes every one of those again**. It needs a running Docker daemon
and takes minutes. The second works on `apps/blog/content/posts`: it writes one
post, proves the dev server serves it without a restart, and removes it again —
the claim no built app can make, because `proxy.ts` caches its read of that
directory in production and must not in development.

Both cost you nothing, which is the part worth knowing: each creates what it
needs rather than borrowing something of yours, and removes it again — the first
starts on a console that has captured nothing and leaves one behind, the second
never names a post you wrote. Nothing of yours is deleted, and the lane can run
twice in a row.

That is the lane's purpose rather than a hazard it happens to carry: seeded
fixtures can only prove the console works against data shaped the way the seed
imagined, and this asks whether it works against yours. But the two script names
sit one word apart, so the difference is written here rather than left to be
discovered. The long form, including the guards that stop an untagged scenario
writing, is in [`apps/e2e/README.md`](apps/e2e/README.md#the-local-lane) and the
Storybook page _Docs/QA/Acceptance Suite Locally_.

### This console serves other repositories' consoles too

The visual-diff console here is also the console of every repository that opts in.
A repository opts in with a `visual-diff.config.json` at its root: its boards, their
labels, the tier → board map, and where its differ, Storybook and board exports are
([`apps/visual-diff-ui/scripts/served-config.mjs`](apps/visual-diff-ui/scripts/served-config.mjs)
checks it at build). A repository whose policy declares no `STORYBOOKS` (torn) gives
each `storybooks[]` entry a `devPort`, the `idPrefixes` of the stories it holds and a
`viewport` for the console's dev link, and a `script` when it does not build with
`build`. A repository whose policy declares `REVIEW_THEMES` (trucutru) may name them
in `themeLabels`; the run panel then offers each as a `--theme` a capture shoots beside
the policy's own themes, compared against nothing and never baselined, and the capture
picker marks a component with a `visual-diff:review-only` story as `(review only)`.
Its policy stays its own: the console reads that repository's
`packages/visual-diff/src/policy.mjs` and runs that repository's differ for capture
and compare, never this one's. It also wears that repository's look: its design
system's `fonts.css` and `tokens.css` (from `packages/ui/src`, or `packages/tokens`),
served after this console's own, so every token the repository defines wins and the
rest keep this console's value ([`apps/visual-diff-ui/lib/look.ts`](apps/visual-diff-ui/lib/look.ts)).

The serving is done by `~/census-consoles.sh`, a script on the owner's machine,
outside every repository (it already serves census). Each morning it resets one
worktree per repository to `origin/main` under `~/.census-morning/worktrees/`, and
starts one `next dev` per opted-in repository from **this** repository's worktree,
on that repository's census port + 10, with:

| Variable                  | Value                                       |
| ------------------------- | ------------------------------------------- |
| `VISUAL_DIFF_SERVED_ROOT` | `~/.census-morning/worktrees/<repo>`        |
| `VISUAL_DIFF_DIST_DIR`    | `.next-<repo>`                              |
| `VISUAL_DIFF_DATA_DIR`    | `~/.census-morning/data/<repo>/visual-diff` |
| `VISUAL_DIFF_LOCK_DIR`    | `~/.census-morning/locks`                   |

Served today:

| Repository      | Port | Since                                                                           |
| --------------- | ---: | ------------------------------------------------------------------------------- |
| acceptance-gate | 3520 | 2026-12-02                                                                      |
| pension-imss    | 3526 | 2026-12-02, the pilot — its own console stays until the parity check retires it |

Nothing is written in a served worktree but its Storybook build: sets, reports and
jobs go to the data directory, and no job writes `__baselines__`. A capture
holds `locks/<repo>.lock`, and while any is held the morning sync leaves this
repository's worktree alone, since every console runs from it. With none of the
variables set — `pnpm dev`, the acceptance suite, a deployment — the console
serves this checkout exactly as before.

Run turbo through the `pnpm` scripts rather than `pnpm turbo run ...` directly.
The scripts wrap turbo in `dotenv run -q --override --` so its credentials come from
this repo's `.env` and never from your shell — a `TURBO_TEAM` exported in a
shell profile would otherwise apply to every repo on the machine.

Toolchain pinned: pnpm 11.20.0 (`packageManager` + sha512), Node 22 (`.nvmrc`),
Turborepo ^2.11.

## How the autonomous loop works

1. I decompose the roadmap into self-contained, story-pointed GitHub issues
   (dependency notes, verification commands, do-not-touch lists).
2. `pnpm sandcastle` plans the open backlog, then per issue: implements in a
   Docker sandbox → reviews with a second agent → pushes its
   `sandcastle/issue-*` branch through the pre-push gate → opens a PR → squash
   auto-merge. With no required check on `main`, a PR whose push passed the
   gate lands at once; a push the gate refuses leaves the issue open, with a
   comment and no PR.
3. `sc:*` labels route model and reasoning effort per issue. Testing
   conventions are enforced in review: AAA shape, testing-pyramid placement,
   every bug fix lands with its regression test.

Rules that keep it honest live in
[`.sandcastle/agent-docs/CODING_STANDARDS.md`](.sandcastle/agent-docs/CODING_STANDARDS.md) —
including the one that matters most: _`.feature` files describe product
requirements and are never edited to make a test pass._

## License

[MIT](LICENSE)

Third-party: the Google «G» in `packages/ui-extend/src/atoms/GoogleSignInButton/` is Google's
brand feature, used under Google's sign-in branding guidelines and not under the MIT
licence; see its [`PROVENANCE.md`](packages/ui-extend/src/atoms/GoogleSignInButton/PROVENANCE.md).
