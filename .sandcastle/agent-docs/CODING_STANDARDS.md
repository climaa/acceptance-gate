# Coding Standards

The reviewer agent loads this during review, with `PROJECT_STANDARDS.md` beside it,
which holds the rules of this repository alone: its workspaces, its languages, its
faces, its product. This file is the same in every repository that shares the
pipeline; where the two disagree, the project's wins. Keep both short and
opinionated — not a generic style guide. They grow only from repeated review
findings, never from ambition.

## Stack & versions

- pnpm **11.20.0** (pinned via `packageManager` + sha512), Node **22** (`.nvmrc`)
- Turborepo monorepo. TypeScript strict; ESLint flat config per workspace
  (`eslint .`, no `--max-warnings=0`) — treat warnings as errors
- **`pnpm gate`** decides whether a change is finished. `.husky/pre-push` runs it
  before every push, and `scripts/gate/manifest.mjs` is the list of its checks
- **`node scripts/gate/with-lock.mjs --name '<what it is>' -- <command>`** runs any
  other heavy command in the gate's queue, one at a time per machine: a whole test
  run by hand, a capture of every story, a measurement. Use it instead of polling for
  a quiet machine. A scoped suite, a typecheck or a lint goes without it, and so do
  `pnpm gate` and `pnpm push`, which take the lock themselves.
  `--no-wait` exits 75 when the lock is held
- **`pnpm format:check`** — Prettier over `**/*.{ts,mts,tsx,mjs,cjs,js,md,mdx,json,css}`.
  Docs and Markdown count. `pnpm format` fixes.
- **`pnpm health:check`** — cognitive-complexity ceiling of **20** per function
  (`scripts/complexity-gate.mjs`, fallow under the hood). Cognitive, not
  cyclomatic, on purpose: a flat sequence of guard-returns is fine, nesting is
  what scores. A diff that trips it fails the gate — extract a helper.
- **`node scripts/crap-gate.mjs`** (the gate's `crap` check) — **CRAP 30** per
  function, CRAP = CC² × (1 − coverage)³ + CC, scored on the coverage maps the
  `test` and `sandcastle` checks write. A function at 30 or more fails unless it is
  on the frozen list at or under its value: `scripts/gate/crap-frozen.json`, or
  `crap-frozen-core.json` beside it for the scripts every repository shares. The
  list **only shrinks**: it is written by `node scripts/crap-gate.mjs --freeze`,
  never by hand, and `--freeze` refuses to add an entry or raise one. The remedy is
  **tests first, then extraction**: cover the function, and only if it still scores
  30 or more split it. Lowering a listed function means running `--freeze` in the
  same PR, so the list keeps the lower value.
- Code, comments, docs and commit messages are **English**

## Workspace conventions

- Internal packages export source directly (`exports` → `./src/*`). **No `dist/`
  build step** — `workspace:*` consumers transpile via `transpilePackages`.
- Don't add a `build` script to a workspace just because turbo's `^build` hint says
  to. Verify `exports`/existing scripts first.
- **`packages/ui` is the core every repository shares, file for file.** It changes in
  acceptance-gate and nowhere else. A component only one product draws, and any
  difference in how a shared one looks, goes in `packages/ui-extend`, which builds on
  `packages/ui` and is never read by it.
- **No component hardcodes a visual value.** Everything resolves through a custom
  property in the token sheet; dark mode remaps semantic roles only.
- **Class names are built with `clsx`** — `clsx('ds-x', cond && 'ds-x--on', className)`, never a ternary between two strings or `filter(Boolean).join(' ')`.
- **A new story ships with its tile.** Every story the differ captures is drawn on its
  tier board (`designs/<stem>.pen`, one file per board), one tile per variant, named by
  its variant key (`designs/STANDARD.md`); a child project's copy of a core story
  (`designs/shared-stories.json`) is drawn in acceptance-gate instead.
  `pnpm turbo run boards:check` fails on a story with no tile, a tile with no story, and
  a tile not named by a variant key. The `.pen` is edited only in the Pencil app, so a
  story an agent adds is not done until someone draws its tile: say so in the PR rather
  than leaving the check red.
- **Theme rendering is `[data-theme="dark"]` on `<html>` — never a live
  `prefers-color-scheme` mechanism.** Storybook's decorator and the visual-diff
  capture URL both set `data-theme` explicitly; a media-query theme would leave
  both blind to dark mode, since a capture pipeline needs a theme it chose, never
  one the capture machine's OS happened to be set to — that rule is absolute
  there. A site's pre-hydration script is the one documented exception: it may consult `prefers-color-scheme` exactly once, as a
  first-visit default when no explicit stored choice exists yet, and only
  because the result still funnels into the same `[data-theme]` attribute the
  toggle writes — an explicit stored choice always wins over it, in either
  direction, so there is still exactly one theme mechanism, not two competing
  ones.
- **Fonts are self-hosted woff2 in `packages/ui-extend/src/fonts/` only.** Never introduce
  `system-ui`/`-apple-system` as a leading family. No component animates on mount —
  Skeleton's shimmer and Spinner's ring are the two sanctioned exceptions, and
  each argues for itself in its own sheet.

## Testing

- **AAA**: every unit test reads Arrange → Act → Assert, blank-line separated, one
  act per test. Gherkin scenarios are the same shape (Given=Arrange, When=Act,
  Then=Assert) — a scenario with two When/Then cycles is the same smell as a test
  with two acts.
- **Testing pyramid**: assert at the lowest layer that can catch the failure.
  Adding an e2e scenario where a unit test suffices is a review finding.
- **A bug fix lands with the regression test that fails without it.**
- **A happy-path-only test suite is a review finding** — name the edge case and the
  error path.
- Don't test the trivial or the generated (getters, config echoes, codegen).
  Coverage is a floor on business logic, never a target.
- Don't disable, skip, or comment out failing tests to make a build pass. Diagnose
  root cause. A skip requires a `reason` comment and must surface in the report.
- **Never unit-test how CSS looks.** Rendered appearance belongs to
  `packages/visual-diff`; that is the entire reason it exists. A test that parses a
  stylesheet to assert a colour, a size or a contrast ratio is a proxy for the
  render and will drift from it.
  - **Appearance** → visual-diff baselines.
  - **Rendered accessibility** → axe, on real DOM (`addon-a11y` in Storybook, the
    Playwright a11y scenario). Note visual-diff catches _change_, not
    _correctness_: a control that fails WCAG AA is baselined green and stays green
    forever, so contrast is axe's, never the differ's and never a token-pair
    test's, except where a project says so.
  - **Structural CSS rules are the exception and stay unit-tested**, because
    pixels cannot see them: no `--c-` reference outside the token sheet, every raw
    token consumed by a semantic role, no literal colours in any rule sheet,
    every role remapped under `[data-theme="dark"]`, the woff2 / no-`system-ui`
    font ban, and `styles.css` staying a manifest of per-component sheets. These
    are architecture and determinism guards — a component reading a raw token
    renders identically today and breaks theming later.

## `.feature` files

- **`.feature` files describe product requirements and are not edited to make a
  test pass.** If a scenario fails and you believe the scenario is wrong, say so in
  the PR and wait for human review.
- **An agent may add a scenario its issue asks for.** The scenario, its steps and the
  raised `EXPECTED_SCENARIOS` land in one PR, whose body names it: a `.feature`
  without its steps stops the whole suite. A diff touches `features/` for that, for a
  change to a scenario the issue itself asks for, or for a move the project's own
  rules name, and for nothing else.

## Scope discipline

- **Strict file scoping:** if the issue says "fix X", edit X. No "while I'm here"
  cleanups — they belong in separate PRs.
- **YAGNI:** zero call sites = don't add it. **No partial features:** if you start,
  finish — no TODO stubs for core functionality.
- Respect every issue's do-not-touch list.
- **Widening a formatter's or linter's scope lands the mechanical reformat as its
  own commit, ahead of the change that widened it.** Adding a glob or a check
  pulls previously-unchecked files into scope, and if that reflow rides inside
  the commit that also does the real work, a reviewer can't tell "the tool did
  this" from "a human decided this" without re-running the tool.

## Comments

- Default to **no comment**. Only add when WHY is non-obvious — a hidden
  constraint, a workaround, a subtle invariant. Never reference the current task.

## Don't

- Push directly to `main`. Always go through a PR.
- Use `git commit --no-verify`, `git commit -n`, `git push --no-verify`, or any
  hook-bypass flag. Hook failures are blockers — fix the cause or stop and report.
- Use `--no-gpg-sign` or other signing bypasses.
- Work around a red gate; diagnose root cause. A push with no receipt in
  `refs/notes/gate` is a push nobody verified.
- Add a `pnpm-workspace.yaml` `overrides:` pin casually.

## When in doubt

- Check existing patterns in the same workspace before introducing a new one.
- Smaller diffs win.
