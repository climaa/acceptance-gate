# acceptance-gate

A public portfolio monorepo whose subject is its own pipeline. Two domains share
one vocabulary here: the **merge pipeline** that decides whether a change may
land, and the **visual-regression** tooling that judges whether the interface
moved. Several words belong to both, which is why this file exists.

This is a glossary. It defines what terms mean, never how anything works.

**Reading this file.** These rulings are the target vocabulary, not a description
of the code — several are not true yet. Follow them in new prose, new names and
new issue bodies. Do not rename existing code, delete a deprecated artifact, or
widen a change to enforce a ruling; each of those is its own board item.

## The repository

**gate**:
Unqualified, the required status check that decides whether a pull request may
merge. Four other things answer to the word and are always qualified: the
_project_ (`acceptance-gate`, this repository), the _package scope_ (`@gate/*`),
the _complexity gate_ (the health check's cognitive-complexity limit), and
_sanity gates_ (the differ's internal checks that a run was not blind).
_Avoid_: the bare word for anything but the required check. Note the board's
Phase 5 title uses the project sense.

**Wave**:
A numbered delivery slice on the project board. Board-only; no referent in code.

**Phase**:
The same kind of slice as a Wave, not a tier above it. Phase 0 preceded Wave 1
and Phase 5 follows Wave 5, so the two words do not form a hierarchy.
_Avoid_: reading Phase as a container for Waves.

**draft**:
A board row with no issue behind it. Invisible to the dispatch queue, so a draft
is never queued work however its status column reads.
_Avoid_: treating a Todo draft and a Todo issue as the same state.

**manual**:
The end-user manual of a product of this repository: `apps/manual` and the
pages it publishes. Its genre is tours first, reference under them. Storybook's
addon-docs pages are _docs_ — developer material, never this. The adjective is
unrelated: a _manual step_ is a human one.
_Avoid_: docs for the end-user manual; manual for Storybook's pages.

**served repository**:
A repository whose consoles this one serves from its own worktree. Its boards,
baselines and Storybook are what the console reads; none of its tracked files is
ever written. This repository is its own served repository when no other is
named.
_Avoid_: target or host repo for it.

## Capturing

**capture**:
The act of producing a screenshot set. A verb, never a noun.
_Avoid_: snapshot, shoot

**screenshot**:
One PNG — a single story rendered at one tier, one viewport and one theme.
_Avoid_: shot, snapshot, image

**screenshot set**:
Every screenshot one capture produced, at one commit. Labelled by release tag.
Short form: _set_.
_Avoid_: snapshot set, capture set

**tier**:
An atomic-design layer: atoms, molecules, organisms or templates.

**viewport**:
Desktop or mobile.

**theme**:
Light or dark.

**locale**:
The language a story listed for the locale axis is captured in, one of
`LOCALES` in the differ's policy. Only listed stories have one; this repository
lists none.

**variant**:
One cell of the capture matrix — a story at one tier, viewport and theme, and
at one locale for a story listed for the locale axis. The addressable unit a
screenshot belongs to.

**variant key**:
The string that names a variant: tier, viewport, theme and story id, joined by `__`.
A story listed for the locale axis carries its locale between the theme and the
story id; every other key has the four parts.
A screenshot's file name and a tile's frame name are both a variant key.
_Avoid_: screenshot key, shot key.

**baselines**:
The screenshot set committed to this repository, which captures are judged
against. Changed by a commit, never by the console. _Canonical_ describes its
status; _corpus_ is prose for the same thing.
_Avoid_: canonical set or corpus as its name.

## Comparing

**before** / **after**:
The two screenshot sets a comparison run judges against each other. Either side
may be `baselines`.
_Avoid_: baseline and candidate for the comparison axis — `baselines` is a set,
not a side.

**diff**:
The generated image showing what moved between before and after.
_Avoid_: the word alone for the verdict or the pixel counts.

**comparison**:
What came of judging one variant's _after_ screenshot against its _before_.
Carries exactly one bucket.

**bucket**:
A comparison's verdict: unchanged, changed, added, removed, errored, or a11y.

**report**:
The record of one comparison run — every comparison it produced, and the
screenshots behind them. Rendered by the console's pages; the differ's own
standalone HTML rendering has been retired.

**design board**:
One of the board images exported from its `designs/<stem>.pen` file into
`designs/exports/`. Shown beside an _after_ screenshot as reference only: it is
never a side of a comparison and never carries a bucket. Short form: _board_.
_Avoid_: design for the screenshot, mock or baseline for the board.

**tile**:
The frame on a design board that draws one story, named by its variant key. Like the
board it sits on, it is reference beside a comparison and never a side of one.
_Avoid_: card, cell, crop. A _crop_ is the region a reader cuts from a board, which may or
may not be a tile.

**tile distance**:
How far one variant's screenshot sits from its tile: 0 % when the two put ink in the same
places, 100 % when they share none. Measured per variant by census. Like the tile, it is
reference beside a comparison: never a side, never a bucket, never a verdict. Past its line
the variant is a gap.
_Avoid_: diff, which is the generated image; comparison; score, which is fallow's.

**token ledger**:
The spacing one capture measured on one variant, each value named by the design
token it matches or the one it is nearest to. Recorded per variant, beside its
screenshot. Like a design board, it is reference beside a comparison: never a
side, never a bucket, never an exit code. Short form: _ledger_.
_Avoid_: audit, lint, check — each already names something here.

**reading**:
One measured property of one element in a token ledger, with its classification:
a design token, a raw value on the scale, off-scale, or exempt.
_Avoid_: finding, which belongs to axe; verdict, which belongs to a comparison.
A measurement has _values_, never readings: the word stays the token ledger's.

**off-scale**:
A spacing value that is not a step of the spacing scale. A description of the
value, not a verdict on the interface: the differ still detects change, not
correctness.
_Avoid_: wrong, invalid, violation.

**design token**:
A named value in `packages/ui-extend/src/tokens.css`. Always qualified: the bare word
_token_ also names OAuth, GitHub and Turbo credentials in this repository.

**summary row**, **report card**:
Stages downstream of a comparison, not synonyms for one. A _summary row_ is a
comparison as recorded; a _report card_ groups one story's variants for reading.

## Running

**job**:
A unit of work the console tracks and shows. One at a time.
_Avoid_: run

**run**:
An execution you invoke — a CLI invocation or a CI workflow run. Never the
console's unit of work.
_Avoid_: run for anything the console displays.

**accept**:
The command that commits a fresh capture as the new `baselines`.

**the acceptance suite**:
The Gherkin end-to-end suite. Unrelated to `accept`, despite this repository's
name.

**smoke lane**:
The scenarios of the acceptance suite tagged `@smoke`: the critical path of
each app, and what a push and a pull request run of the suite. The tag is on
the scenario, in its `.feature`.
_Avoid_: smoke test for a single scenario; the bare word, which is also a
feature's name (`smoke.feature`).

**regression**:
The whole acceptance suite, every scenario, run each night and before a
release. Not a tag: a scenario with no tag is in it.
_Avoid_: full suite, which `--tier full` already names for the gate.

**refusal**:
A mutation the console declines to perform, together with the sentence saying
why. An HTTP error status and a thrown budget error are neither of these.

**artifact directory** / **data directory**:
Two different directories, both named `.visual-diff`. The _artifact directory_
holds one differ run's output. The _data directory_ is the console's store of
sets, reports and jobs. Always qualified; the bare name is ambiguous.

**Mode**:
Unqualified, one cell of the capture matrix — a tier, a viewport, a theme.
Job modes and comparison modes are always qualified.
_Avoid_: the bare word for a job tab or a viewer mode.

## Measuring

**measure**:
The act of producing a measurement. A verb, never a noun.
_Avoid_: audit, scan, collect.

**measurement**:
The committed file every dimension's numbers come from, at one commit. One per
repository. A layout shift read in production can belong to another commit, the
published one: the measurement then names that one beside it.
_Avoid_: report, which is the console's; snapshot, which is retired; coverage,
which is one dimension, not the whole.

**history**:
The committed list of earlier measurements' headline values, one point per
measured commit.
_Avoid_: log, timeline.

**dimension**:
One of the four things a measurement covers: Code, Visual, Acceptance, Health.
_Layer_ survives only in prose, for a band of the testing pyramid figure.
_Avoid_: layer, tier (atomic design's), mode.

**category**:
One of the three groups a workspace belongs to: packages, apps, scripts.
_Avoid_: tier, group, area.

**core package**:
A package this repository shares with its child projects, each of which keeps a
copy at the same path: the logger, the interface, the differ, the acceptance
suites' kit, the Next apps' kit, the Storybook's kit, the manual's kit and the
compiler settings. A
child with no manual has no copy of the manual's. Still in the
category `packages`; census lists it apart. A child leaves its copy to this
repository to measure, and its sidebar shows the row _locked_;
`packages/ui` is still measured there until the child's own components are in
`packages/ui-extend`. `scripts/`, `.sandcastle/` and the pixel perfect skill are
copied and locked the same way, once the child's own scripts are in `tools/`.
The scenario that checks the Storybook's kit is left to this repository too:
a child whose Storybook is built on its copy is not asked for one.
_Avoid_: shared package, which any `packages/*` is within its own repository;
core for a fourth category.

**extend package**:
`packages/ui-extend`: what a repository adds to the shared interface, its own
components, design tokens and faces. It builds on `packages/ui` and is never read by
it. Not a core package: each repository's is its own, and is measured where it is.
_Avoid_: theme, which is light or dark; fork, copy, override.

**gap**:
One thing a dimension expected and did not find, named by what is missing and
where. Each one may become an issue.
_Avoid_: hole; finding, which belongs to axe; violation; failure.

**priority**:
How much one piece of dead code or one styling finding matters, decided by census
and not by fallow: high, medium, low, or _to verify_ for one that is probably there
on purpose or loaded by name. A styling finding is never high. Never a gap: neither
opens one.
_Avoid_: severity, which is fallow's and the same for every one; bucket; level.

**layout shift**:
How much a page moves while its responses arrive late, per address and viewport,
read from the real app in a browser: 0 when nothing moves. A worst case made on
purpose, never what readers' own browsers report. Past its line the address's
route is a gap.
_Avoid_: CLS alone in prose, which readers take for the field figure; diff and
tile distance, which compare two images.

**page metadata**:
What a Next.js page states about itself for a browser tab, a search result and a
link preview: its title, description, `openGraph` and the rest. _Own_ when the
page states it, _inherited_ when only a layout above does, _none_ otherwise.
Inherited is a gap as much as none: every such route shows the same preview.
Read from the files, so it says that a page states some, never which fields
are served. Short form: _metadata_.
_Avoid_: SEO, head, meta tags.

**largest paint**:
How long a page's largest element takes to show, per address and viewport, read
from the real app in census's browser in a load of its own with nothing made
late. The library's figure, LCP, on this machine and this network: never what
readers' own browsers report. Read beside the layout shift, never in the same
load, whose late responses would slow it on purpose. Past 4 s the address's
route is a gap; between 2.5 s and 4 s it needs work and is none.
_Avoid_: LCP alone in prose, which readers take for the field figure; speed,
performance, load time.

**serve entry**:
What a repository states about one of its apps so that its layout shift can be
measured: where it is published, and how it is built and started locally. An app
with none is left out on purpose. Unrelated to a _served repository_, which is
about whose consoles this one serves.
_Avoid_: served app; server.

**integration test**:
A vitest case whose file reaches past the code under test into something real:
it renders a component, starts a process, writes to a disk it made, or opens a
server, a database or a browser. Decided per file, from its source.
_Avoid_: component test as a third kind; the rule has two.

**unit test**:
A vitest case whose file reaches none of those. Reading a committed fixture is
not reaching.
_Avoid_: the word for every vitest case: the measurement's `pyramid.unit` is all
of them, and `pyramid.vitest` is the split.

**visit**:
A page's route opened by a scenario that passed: loaded, reached by a link or
pushed. An address asked for without a page is none, and neither is one that
answers with a miss. A deployed app's route with no visit is a gap.
_Avoid_: coverage, which is Code's; hit; page view, which is analytics'.

**end-to-end test**:
A scenario of the acceptance suite. The tip of the Code page's pyramid.
_Avoid_: E2E for a vitest case that drives a browser, which is an integration test.

## Auditing

**discovery**:
What census reads about a repository it does not own, from its files alone,
before measuring it. Written outside that repository.
_Avoid_: scan, detect, as nouns for it.

**level**:
How much of an audit runs: 1 static (nothing of the repository is run), 2
tests, 3 visual, 4 acceptance.
_Avoid_: tier (atomic design's), mode.

**audit**:
One measurement of a repository this one does not own, at one level, and the
report made from it.
_Avoid_: review, scan.

**override**:
A field a checkout's `census.config.json` states, replacing whole what
discovery would have said for it. A file that states every field overrides
everything; a checkout with no file is measured from its discovery alone.
_Avoid_: patch, merge, which suggest key-by-key blending.

**verdict**:
The written answer an audit report leads with: can this be built on, and at
what cost. Written by a person, never computed from the numbers.
_Avoid_: grade, score, which are fallow's.

## Touring

**product**:
What a manual is the manual of, for the people who use it: the visual-diff
console here. A manual with one product opens on its tour; one with several
opens on a question that picks the tours. Named in a manual's path only where
it has several.
_Avoid_: app or workspace, which are the code's; project, which is this
repository.

**tour**:
A short ordered walk through a product, a few tour steps long, that can be read
as a page or played. A manual's tours come first; its reference pages sit under
them.
_Avoid_: walkthrough, guide, demo, onboarding.

**tour step**:
One stop of a tour: a still, its callouts and the words for each, anchored on
one acceptance-suite scenario that checks what it shows at merge.
_Avoid_: step alone, which is Gherkin's; slide; page.

**still**:
The image a tour step shows: a product's screen photographed by a capture, at
one viewport and one theme, with no device drawn around it. Never cropped into
a second file: at a phone's width it is cropped where it is shown.
_Avoid_: screenshot, which is one story at one variant; image; frame, which is
the design board's.

**callout**:
A numbered circle on a still, set on the corner of the element it names from
that element's measured box, and the same number in the list under the still.
The one being read is _current_: a ring on the circle and an outline on the
element, nothing else.
_Avoid_: hotspot, pin, marker for the place; spotlight, which is not drawn.

**playback**:
A tour shown on a timer, one callout at a time: the still on a stage, the
caption under it, a pause control and a scrubber with one segment per tour
step. Starts only when asked and stops when told. The same tour read is not
playback.
_Avoid_: video, which is an export; animation; autoplay.

**narration**:
The words a tour says, one line per callout: the caption in playback and the
transcript under the player. Text first; sound, where there is any, reads the
same words and is off by default.
_Avoid_: voice-over or subtitles for the words themselves; caption for the
whole of it, which is one line.

**export**:
A tour's playback written out as a file that plays outside the manual, made
from the same stills and narration. A noun for the file and a verb for making
it.
_Avoid_: recording or render, which suggest a camera on a screen; the bare
word for a design board's export into `designs/exports/`, which is the board's.

## Deprecated

**snapshot**:
Retired as a domain term. Use _screenshot_ for the image and _screenshot set_
for the collection. (Unrelated to the React store-subscription sense.)

**run (as a job mode)**:
A retired synonym for `capture`. The literal survives so historical rows still
parse; it names nothing new.
