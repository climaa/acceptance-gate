# @gate/visual-diff

The self-built CLI that gates PRs on rendered appearance: captures every Storybook story
as a screenshot, compares it against a committed baseline corpus, and reports what moved.
No SaaS, no Chromatic — Playwright, pixelmatch, and a filesystem of PNGs this repo owns.

## Scope: a change detector, not a correctness oracle

`packages/visual-diff` exists so nothing else has to guess what CSS renders like.
Per `.sandcastle/agent-docs/CODING_STANDARDS.md`: **appearance belongs here, never to a
unit test that parses a stylesheet and asserts a colour or a ratio** — that's a proxy for
the render and drifts from it. Rendered accessibility is axe's job, not the differ's.

The distinction matters because a passing run only proves the UI **didn't move** —
it says nothing about whether the UI is _good_. A control that fails WCAG AA is
baselined green and stays green forever on pixels alone, which is why every capture also
runs an axe scan (`wcag2a`/`wcag2aa`/`wcag21a`/`wcag21aa`) and an accessibility violation
outranks the pixel verdict: a story with an a11y hit is bucketed `a11y`, never quietly
folded into `changed` or `unchanged` where accepting it would make the violation permanent.

The token ledger is informational in the same way a design board is: it names
spacing in design-token terms beside a comparison and never changes its bucket.
Its CDP trace is budgeted per element walked (`LEDGER.trace`), so a screen of a few
hundred elements is traced whole; each ledger records in `traced` how many elements the
trace reached, and light and dark are compared only when both reached as far.

## One package, one file of its own

This is a core package: every repository of the family keeps the same copy of it, file for
file. What two repositories answer differently is in `src/project.mjs` — which apps have
screens, the locales, the Storybooks, the two baseline budgets, the pixel threshold, the
looks captured only for review, and the paddings its own components keep off the scale.
That file and its test, `src/__tests__/project.test.mjs`, are the two a repository writes;
a change to any other belongs in acceptance-gate.

## How it works

### The capture matrix

Every Storybook story under `packages/{ui,ui-extend}/src/{atoms,molecules,organisms,templates}/`,
and every story under one of this repository's `APP_ROOTS` as the `screens` tier, is
captured across a tier-dependent axis of viewport and theme, defined once in
`src/policy.mjs` and consumed identically by capture, Storybook's own preview decorator,
and the atomic-design boundary lint — one set of numbers, named once:

| Tier        | Viewports        | Themes       | Shots/story |
| ----------- | ---------------- | ------------ | ----------- |
| `atoms`     | desktop          | light + dark | 2           |
| `molecules` | desktop          | light + dark | 2           |
| `organisms` | desktop + mobile | light + dark | 4           |
| `templates` | desktop + mobile | light + dark | 4           |
| `screens`   | desktop + mobile | light + dark | 4           |

(`desktop` 1280×800, `mobile` 390×844, `deviceScaleFactor: 1`.) A story can opt out of
this default with a tag: `visual-diff:skip` excludes it entirely (reported, not hidden),
`visual-diff:review-only` leaves it out of every gate run and every accept, for the console
to capture when a person asks,
`visual-diff:fullpage` shoots the whole page instead of the `#storybook-root` capture
target, `visual-diff:all-viewports` widens an atom/molecule to both viewports, and
`visual-diff:mobile-only` narrows a story to the mobile viewport alone, for a component
that only exists on a phone; a story carrying both is refused. `visual-diff:absent` changes
nothing about the shot: it declares a story that draws nothing on purpose, so its token
ledger is recorded empty rather than warned about. `visual-diff:absent-mobile` declares the
same of the mobile viewport alone, for a story that draws at desktop and nothing on a phone
(a drawer closed below its breakpoint). `visual-diff:unmeasured` also changes nothing about
the shot, and differs from `visual-diff:absent` in what it declares: `absent`, the story
draws nothing; `unmeasured`, the story draws, and nothing it draws is spaced (a decorative
avatar of `aria-hidden` boxes with no padding, gap, role or `ds-*` class), so its empty
ledger is recorded rather than warned about. A walk that finds an element under either tag
keeps its ledger and warns that the tag is stale.

The stories come from every Storybook build in `PATHS.storybookStatics`, each read from
its own `index.json` and served on its own for its own stories, since Storybook refs never
merge into a static index. Here it is `apps/storybook` alone. A child with a React Native
package lists its native Storybook's build second, and `tierOf()` places a story under
`packages/ui-native/src/<tier>/` as it places one under `packages/ui/src/<tier>/`. A story
id two builds both list is refused, since one id names one baseline. The first build must
list stories; a later one that lists none yet (a package whose first story has not landed)
is read as none, and the report warns about it.

`screens` is a whole page of an app, drawn by a story beside the route it stands for
(`app/_screens/`). The tier's roots are `APP_ROOTS` in `src/project.mjs`. Here the console
is one of them, because it is the product. A child project lists its own apps there and
keeps the console out.

Each shot is keyed `{tier}__{viewport}__{theme}__{storyId}.png` — Storybook ids are
`[a-z0-9-]` only, so the `__` separator can't collide — and lands in
`packages/visual-diff/__baselines__/` once accepted.

### Determinism

A screenshot is only a signal if two runs of the same commit agree pixel-for-pixel. Every
capture runs inside one pinned Chromium context with:

- the clock and `Math.random` frozen (fixed ISO instant, seeded PRNG) so nothing time- or
  chance-dependent renders differently between runs
- the **zone** pinned to UTC alongside that instant — a pinned clock read through the
  capturing machine's own zone is only half a pin, and near a boundary it is two
  different calendar days
- animations, transitions, caret blink, and smooth scroll killed via injected CSS
- font-rendering flags pinned (`--disable-lcd-text`, `--force-color-profile=srgb`, …) —
  a laptop and a CI container hint glyph edges differently, and this is the fix
- network locked to loopback only — a story that reaches for a web font or an analytics
  beacon fails into the same empty state every time, rather than flaking on whoever's
  network is slow that day
- a render-phase wait (Storybook's own `finished`/`completed`/`played` tracking), then an
  error-overlay check, then a `document.fonts.check` wait — a `font-display: block` race
  is the worst silent flake there is
- a **stable-shot loop**: every capture is taken twice with a jittered wait between, and
  only accepted once the pair is byte-identical (3 retries before giving up)

Two **sanity gates** run after capture, before comparison, and fail the whole run
(exit `2`, not a diff) rather than pass green on a lie: `themeSanity` (if a multi-theme
story is byte-identical across themes, theme wiring is broken) and `viewportSanity` (if no
multi-viewport story ever got narrower at the smaller viewport, the viewport isn't being
applied). A wiring bug is not a UI change, and the run says so.

### Comparing two shots

`pixelmatch` runs on the **overlap box** only — the shared top-left region when two shots
differ in size — using perceptual distance (OKLab with HyAB since pixelmatch 8) with antialiasing excluded, so a
laptop's and CI's differently-hinted glyph edges don't count as a diff. Anything outside
the overlap (one shot literally has no pixel there) is counted by arithmetic as
**margin pixels**, not pixel-compared. The two are summed for the verdict but sorted
separately: reports rank worst-first by _shared-region_ diff pixels alone, so a story
that simply got taller (huge margin) never outranks a story with a genuine few-hundred-pixel
repaint.

The allowance is `max(40px, 0.05% of the union area)` — a flat floor so small atoms
aren't held to an unreasonably tight ratio, and a ratio so a 1280×800 template isn't held
to the same 40px an icon is. `VISUAL_DIFF_STRICT=1` drops the allowance to zero for a
nightly double-capture flake check; it is not meant for routine PR gating.

### A screenshot against its tile

`src/tile.mjs` (exported as `@gate/visual-diff/tile`) measures something the check never
does: how far a baselined screenshot sits from the tile its design board draws for it. A
tile is reference beside a comparison, never a side of one (`CONTEXT.md`, _tile_), so the
result is a **tile distance**, never a bucket, a verdict or an exit code. Census records it
per variant (`pnpm census:measure`) and files the far ones as `tile-mismatch` gaps; the
`pixel-perfect-session` skill crops its tiles with the same `cropToDesignPixels`.

pixelmatch does not answer this question. A tile is drawn, not captured: its glyphs come
from another rasteriser and its export is box-averaged from another scale, so a well-drawn
tile differs on every line of text. And two screens on one ground share most of their
pixels: a tile of the report page beside a screenshot of a dialog over it differed by
7.6 %, less than a well-drawn Prose tile.

What tells them apart is where the ink is. Each image becomes a map of 8 px cells
(`CELL`), a cell marked when one of its pixels stands `INK_DISTANCE` from the image's
ground, its most common colour rather than a corner, which a scrim can cover. A cell
matches when the other map has ink within one cell (`TOLERANCE`), so a line a few pixels
off still matches. The distance is 1 minus the F1 of the two maps over the box they share
from the top left, and a size change is reported beside it, never folded in. Fewer than
`MIN_UNMATCHED` unmatched cells read as 0: on a strip a few pixels tall, two edge cells
would otherwise outweigh everything the two share.

Measured on the corpus of 6 December 2026 (408 variants), the median tile scores 0, and
every variant past 50 % had a tile that drew placeholders, another state or overlapping
text. Where the
line sits is census's policy (`TILE_MISMATCH` in `apps/census/lib/collect/tiles.ts`), not
this module's.

## Running it

```bash
pnpm --filter @gate/storybook build   # capture needs the built static output, not `dev`
pnpm visual-diff                      # check: capture + compare against __baselines__
pnpm visual-diff:accept               # the new baselines — runs in the pinned container (Docker required)
```

Equivalently, direct CLI invocation with a filter (only stories whose id/title contain
the substring):

```bash
node packages/visual-diff/src/cli.mjs check --filter button
```

Review `packages/visual-diff/.visual-diff/summary.md` for the worst-first table, and
`packages/visual-diff/.visual-diff/diffs/` for a PNG per failing variant. The console
(`apps/visual-diff-ui`) renders the fuller report — baseline/candidate/diff triptychs,
blink and onion-skin compare tools — for a run it has ingested.

**First run against a fresh clone**, before any baselines are accepted: `__baselines__`
doesn't exist yet, so every capture reports `added` and `check` exits `1` — this is
expected, not a failure of the tool. `pnpm visual-diff:accept` establishes the corpus.

**Captures assume the pinned Playwright container** (`mcr.microsoft.com/playwright:v1.62.1-noble`,
named in `policy.mjs`'s `HOST`) — the same image locally and in CI. Running bare-metal is
not guaranteed a clean capture (font-rendering and platform drift are exactly what the
determinism controls above exist to route around); a bare-metal capture is only useful
for a quick local sanity check, not for accepting baselines.

### Running the pinned container locally

`accept` carries no host guard (see below), so a bare-metal `accept` doesn't fail loud —
it silently writes baselines rendered by whatever font/graphics stack the host has, then
stamps `BASELINE_ENV.json` as if they came from the pinned container. Which is why the
container is the front door, not a recipe to remember: `pnpm visual-diff:accept` routes
through `scripts/visual-diff-container.mjs`, and the same wrapper runs `check` in the
container too:

```bash
pnpm visual-diff:container check      # review packages/visual-diff/.visual-diff/summary.md
pnpm visual-diff:accept               # the container-run accept
```

The wrapper brings the Storybook build up to date on the host first, with
`pnpm turbo run build --filter=@gate/storybook`. The static output is not
platform-dependent, and turbo hashes `@gate/ui`'s sources into it, so an unchanged
tree is a cache hit and a changed one rebuilds. A capture never reads a build from
before the latest component change. If the build fails, nothing is captured.

What the wrapper composes (further arguments — `--filter`, say — pass to the CLI
verbatim):

```bash
docker run --rm --ipc=host --platform=linux/arm64 \
  -v "$(pwd)":/repo -w /repo \
  -e PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
  mcr.microsoft.com/playwright:v1.62.1-noble \
  node packages/visual-diff/src/cli.mjs <check|accept> [options]
```

No `pnpm install` inside the container — every dependency this package touches
(`playwright`, `pixelmatch`, `pngjs`, `@axe-core/playwright`) is pure JS with no native
binaries to rebuild per-OS, so the host-installed `node_modules` works as-is once
mounted. `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright` points Playwright at the browser
already baked into the image instead of the host's own Playwright cache (which won't
exist, or won't be the right OS's build, inside the container). `--ipc=host` avoids
Chromium crashing against Docker's default 64MB `/dev/shm`. `--platform=linux/arm64`
pins the image to the architecture `BASELINE_ENV.json` records, so an amd64 host can't
silently accept baselines CI's arm64 guard would then reject on every run — on amd64
that means qemu emulation, slow and possibly crashy, but loud rather than corrupting.

If bare-metal output has already landed in the working tree, discard it before rerunning
in the container — both the committed baselines the `accept` touched and any newly
untracked ones it added:

```bash
git checkout -- packages/visual-diff/__baselines__/
git clean -fd packages/visual-diff/__baselines__/
```

### The console's captures, and a served repository's

The console (`apps/visual-diff-ui`) captures with its own script,
`apps/visual-diff-ui/scripts/capture-set.mjs`. It is the console's, not this
package's, and it is never read from a served repository: a console serving another
checkout (`VISUAL_DIFF_SERVED_ROOT`) runs this repository's copy of the script against
that checkout's differ. In the pinned container the script rides in on its own
read-only mount, `/console`, beside the checkout at `/repo` and the data directory at
`/data`.

**Whose policy reads a served repository's sets: the served repository's, everywhere.**
The script is handed `--differ <dir>`, the directory the served repository's
`visual-diff.config.json` names, and imports `commands` and `ledger` from it by path, so
the capture runs that differ's policy, its capture and its ledger. A compare in the
console loads `policy`, `compare`, `ledger`, `artifacts` and `capture` from the same
directory at request time (`apps/visual-diff-ui/lib/differ.ts`), and the console's
build aliases `@gate/visual-diff/policy` to that differ's `policy.mjs`
(`apps/visual-diff-ui/scripts/served-differ.mjs`), so every key, tier and locale the
pages read is that repository's too. Its sets are never parsed, paired or compared
under this package's policy: a child that lists a locale this one does not keeps those
shots. With no repository named, the console runs this package, as it always has.

A served worktree is read, never written. The Storybook build is the one output a
capture leaves there, and it is ignored. The artifacts `check` writes under the root
(`summary.json`, `summary.md`, `diffs/`) go to `<data dir>/artifacts/` instead, and the
sets, reports and jobs live in the data directory as they always have. With
`VISUAL_DIFF_LOCK_DIR` set, a capture holds `<lock dir>/<repo>.lock`, the morning sync's
lock, for the build and the capture, and is refused while a live process holds it.

### The host guard

`check` reads `__baselines__/BASELINE_ENV.json` and compares `platform`/`arch`/`image`/
`playwright` against the machine actually running. A mismatch blocks the run (exit `2`)
rather than comparing shots that were never rendered the same way — pass
`--allow-host-mismatch` (or `VISUAL_DIFF_ALLOW_HOST_MISMATCH=1`) to downgrade it to a
warning when you know what you're doing; the pixel verdict itself still stands. `accept`
carries no host guard — it produces the new baseline, so there's nothing yet to be
comparable to — but it restamps `BASELINE_ENV.json` with the accepting machine's
fingerprint every time.

### Exit codes

```text
0  unchanged
1  a human must look   (any changed/added/removed/errored/a11y variant)
2  the gate is broken  (corpus never built, a sanity gate tripped, host mismatch, accept over budget)
```

`2` is deliberately never merged into `1` — "the corpus never built" is not a diff
report, and a broken-gate message is written to stderr, not stdout, so a red CI job reads
it first.

### Accepting baselines

`accept` is all-or-nothing: if any capture errored or holds an axe violation, nothing is
written. It rewrites only the baselines `check` would call changed, so render noise under
the thresholds never becomes a diff to commit. Before writing
anything it checks the two budgets in `src/project.mjs`, one per PNG and one for the whole
corpus, and refuses the entire accept if either is exceeded. An unfiltered accept prunes
baseline keys nothing in the run claimed (deleted or renamed stories); a filtered accept
(`--filter`) leaves out-of-scope baselines untouched instead.

## Artifacts

Everything below is written to `packages/visual-diff/.visual-diff/` — gitignored,
per-run scratch output. `packages/visual-diff/__baselines__/` is the opposite: **committed**,
and the only directory here that is.

| File              | What it is                                                                                                                                                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `summary.json`    | Schema-versioned machine output: counts, thresholds, host env, every non-unchanged variant, worst-first                                                                                                                          |
| `summary.md`      | The diff body of the PR comment, rendered only from `summary.json` — never re-derived from raw rows, so the two can't disagree about what changed. Carries no run-specific links; `pr.yml` appends those to the comment it posts |
| `diffs/{key}.png` | One diff image per failing variant only — never generated for `unchanged`, to keep artifact size down                                                                                                                            |

## CI status

Wired, and deliberately not a required check. A `visual-diff` job in
`.github/workflows/pr.yml` runs `pnpm visual-diff` on every non-draft PR — same pinned
`mcr.microsoft.com/playwright:v1.62.1-noble` container, on the matching `arm64` runner —
posts `summary.md` as a sticky PR comment (created once, updated in place on later
pushes), and uploads `summary.md`, `summary.json` and the diff PNGs as a workflow
artifact. The job fails its own status on a real diff (a visible ❌ in the PR checks
list), but it is never added to `gate.needs`, so it never blocks a merge on its own.

On a red run the comment carries a link footer the file itself cannot: the uploaded
artifact, this run, and — on a same-repo PR — a dispatch link for `accept-baselines`
scoped to the branch. `summary.md` holds no URLs on purpose (it has no run to name when
a developer produces it locally), so those are built in `pr.yml` from `context`, which is
the only place a run id exists. That is also why the comment names the dispatch as the
first way to accept: a reviewer without Docker or arm64 hardware should not have to open
this file to find the way forward.

That's intentional, not a gap to close later. Per
[`visual-regression-with-agents.mdx`](../../apps/blog/content/posts/visual-regression-with-agents.mdx):
a numeric pixel threshold stops being a safety net once change volume is high, and
approving a baseline has to cost the same as reviewing a code diff — a person, reading
the PR, not a required check nobody looks at before merging. `pnpm --filter
@gate/visual-diff test` (the unit suite) still runs in CI as part of the generic `test`
job, same as before, and — like every job in this file — is gated by `gate.needs`.

Two more workflows close the accept loop:

- **`accept-baselines.yml`** (manual `workflow_dispatch`) runs `accept` on the same
  pinned container/runner pair, for a maintainer without local Docker or arm64
  hardware. Dispatched on a feature branch, it commits the accepted corpus back to that
  branch, so the baselines land in the PR that moved the pixels; dispatched on `main`,
  it opens a `chore/accept-baselines-*` PR instead. Both ends stay human — a person
  dispatches it, and a person reviews the PNGs before anything merges. One wrinkle: a
  push made with the workflow's own token starts no workflows, so the gate needs a
  close/reopen (or any human push) before the resulting PR can go green.
- **`nightly-determinism.yml`** (03:17 UTC cron, dispatchable by hand) captures
  `main`'s corpus twice under `VISUAL_DIFF_STRICT=1` — the zero-allowance mode named
  above. One red capture is run-to-run flake; two red on the same story is
  deterministic drift from the committed corpus. Each capture's report uploads as its
  own artifact so the two can be compared.

## Version pins

`playwright` is pinned exactly (`1.62.1`, no caret) — it has to match `HOST.comparedKeys`
and the `mcr.microsoft.com/playwright:v1.62.1-noble` image tag named in `policy.mjs`
exactly, or the host guard blocks every run. A Playwright bump is a hand-authored change
that moves the pin, the image tag, and the baselines together — never a bot PR (see
`apps/e2e/README.md`'s matching pin for the same reason).
