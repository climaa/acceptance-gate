# Sandcastle — Orchestrator Guide

Sandcastle is an autonomous multi-agent system that reads the open GitHub issue
backlog, plans which issues can run in parallel, implements them in isolated
Docker sandboxes, reviews the result, and opens PRs into `main`.

---

## Running it

```bash
# From the repo root (preferred)
pnpm sandcastle

# Or directly
npx tsx .sandcastle/main.mts
```

Both forms run `main.mts` and iterate until the backlog is clear (or
`MAX_ITERATIONS` is reached, default 10). A run refuses to start when `origin/main`
holds a newer `.sandcastle/` or `scripts/gate/` file than the checkout: it names the
files and the command to run. `SANDCASTLE_ALLOW_STALE=1` starts it anyway.

---

## What this repository answers for itself

This directory is the same in every repository that shares the pipeline, but for
three files: `project.mts` (how PRs land, the remote cache, the CLI version, the tools
the image must hold), `Dockerfile.project` (what the image adds) and
`agent-docs/PROJECT_STANDARDS.md` (the rules of this repository alone).

---

## Four-phase loop

Each iteration executes in order:

| Phase       | Agent             | Prompt file                      | What it does                                                                                                                                                                                                                                                       |
| ----------- | ----------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 Plan      | Opus 5.5 · medium | `agent-docs/plan-prompt.md`      | Reads open issues, builds a dependency graph, outputs a `<plan>` JSON of unblocked issues                                                                                                                                                                          |
| 2 Implement | Opus 5.5 · medium | `agent-docs/implement-prompt.md` | Writes code, tests, and commits on the issue branch                                                                                                                                                                                                                |
| 3 Review    | Opus 5.5 · medium | `agent-docs/review-prompt.md`    | Checks the branch for correctness/style; may commit fixups                                                                                                                                                                                                         |
| 4 Merge     | Sonnet 5.5 · low  | `agent-docs/merge-prompt.md`     | Opens a PR per branch, lands it the way `project.mts` says, closes the issue. Never resolves a conflict: the host queue (`sandcastle-pr-queue.mts`) resolves only a CHANGELOG.md conflict where both sides added lines, and leaves every other conflict to a human |

Model and effort per role are pinned in `sandcastle-agent-profiles.mts` — that
file is the source of truth; this table mirrors it.

Implement + Review share one Docker sandbox per issue. All issue pipelines
run serially: concurrent `pnpm install` deadlocked on pnpm 10.x in production,
and while the repo now pins 11.20.0, serial execution stays as a precaution.

### Overriding the model per issue or per run

Resolution order is **`PROFILES` < env var < issue label**. Rules live in
`sandcastle-model-overrides.mts` (pure, unit-tested).

Labels bind **per issue**, and only for `implementer` / `reviewer` — the planner
runs once before any issue exists and the merger runs once for all branches, so
`sc:planner:*` / `sc:merger:*` on an issue is a hard error, not a no-op. Env vars
bind **per run**, for any role:

```bash
gh issue edit 2079 --add-label "sc:implementer:sonnet-5-5"    # per issue
gh issue edit 2079 --add-label "sc:implementer:effort:high"   # weak at medium: effort first,
gh issue edit 2079 --add-label "sc:implementer:opus-5"        # then the previous default model
SC_MERGER_MODEL=sonnet-5 SC_MERGER_EFFORT=medium pnpm sandcastle   # per run: merger rollback
```

Accepted models are `opus-5-6`, `opus-5-5`, `opus-5` and the same three of `sonnet`
(aliases or canonical ids); efforts are `low|medium|high|xhigh|max`, with `max`
Opus-only. Anything else **fails the run before a sandbox is created** — a typo must
never silently fall back to the expensive default. `gh issue edit --add-label` also
refuses labels that do not exist, which is a second, free typo guard. The vocabulary is
already created; to recreate it, note the braces — in zsh `"$r:effort"` is parsed as a
`:e` modifier and silently produces `sc:ffort:…`:

```bash
for r in implementer reviewer; do
  for e in low medium high xhigh max; do
    gh label create "sc:${r}:effort:${e}" --color D4C5F9 --description "Sandcastle effort override"
  done
done
```

---

## Branch-name format

The planner always assigns branches in the form:

```
sandcastle/issue-{id}-{slug}
```

Example: `sandcastle/issue-475-sandcastle-readme`

The orchestrator parses this format to map branches back to issue IDs when rescuing
stranded branches.

---

## Completion-signal convention

Every agent (implementer, reviewer, merger) outputs the literal string:

```
<promise>COMPLETE</promise>
```

as its final line. Sandcastle's SDK watches stdout for this token to know the
agent has finished cleanly. If background processes are still running when the
signal fires, the detector misses it and the idle timer kills the run
instead — which means the branch may be stranded and the issue left open.

**This is why all prompt files explicitly forbid `run_in_background: true`**
(a completion-signal detection fix from production). Agents must poll with foreground loops
(`while sleep 30; do …; done`) instead.

### Per-phase `idleTimeoutSeconds` budgets

Each `sandcastle.run`/`sandbox.run` call in the orchestrator sets an explicit
`idleTimeoutSeconds` to avoid mid-run crashes:

| Phase       | `idleTimeoutSeconds` | Rationale                                                              |
| ----------- | -------------------- | ---------------------------------------------------------------------- |
| Planner     | 600                  | Fast, emits output continuously; 10 min is sufficient                  |
| Implementer | 1200                 | Slow `pnpm install` + test runs can take up to 20 min on the slow path |
| Reviewer    | 1200                 | Same budget as implementer — file reading can run for several minutes  |
| Merger      | 1800                 | Under auto-merge, a poll of 30 s × 40 = up to 20 min, plus CI overhead |

The merger's loop echoes its state each time (`echo "poll $i: state=$PR_STATE"`) to
keep the idle detector from firing early.

---

## No `run_in_background` rule

Prompt files carry this block (fixes stranded-branch signal-detection failures):

> **Do not use `run_in_background: true` for any bash call.** Poll with
> foreground loops so this process holds no open background handles when you
> emit `<promise>COMPLETE</promise>`. Sandcastle's completion-signal detector
> misses the signal if background tasks are pending.

`__tests__/sandcastle-no-background-bash.test.ts` enforces this.

---

## `.env` setup

Copy `.env.example` to `.env` and fill in:

| Variable                  | Purpose                                                                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLAUDE_CODE_OAUTH_TOKEN` | Authenticates the Claude Code CLI inside Docker sandboxes. Use your Claude subscription token (OAuth) or an API key — see the comment in `.env.example`.                                    |
| `GH_TOKEN`                | GitHub PAT used by the `gh` CLI for reading issues, opening PRs, and merging. Use a **fine-grained PAT scoped to this repo only** — never a classic `repo`-scope token. See `.env.example`. |

`.env` is gitignored — never commit it.
Every key in it reaches every sandbox, so a run refuses to start when it names any
other than these two or a `pnpm_config_*` one (`sandcastle-env-allowlist.mts`).

`TURBO_TOKEN`/`TURBO_TEAM` live in the **repo-root** `.env` (see the root
`.env.example`) — the split is forced: the package hardcodes this path. Keep
`TURBO_*` out of this file, or the copy is injected into every sandbox and
shadows the values threaded in via `docker({ env })`. Turbo credentials never
come from the host shell, so an exported `TURBO_TEAM` cannot redirect this cache.

---

## Gitignored paths

Two directories are created at runtime and are listed in `.gitignore`:

- `logs/` — per-run agent stdout captured by the SDK; `logs/ci-trigger.log` has one line per host push
- `worktrees/` — Docker bind-mount paths for each sandbox

Delete them freely; they are regenerated on the next run.

---

## CODING_STANDARDS.md

`agent-docs/CODING_STANDARDS.md` and `PROJECT_STANDARDS.md` are loaded by the
**reviewer** agent. They codify what static analysis cannot catch: the first in every
repository, the second in this one. Update them when a repeated review comment reveals
a convention gap.

---

## Issues that produce no changes

An implementer that finds nothing to do is behaving correctly: it emits the
completion signal and commits nothing. That used to leave the issue open and
unmarked, so the next iteration's planner proposed it again — a fresh sandbox
and a full agent cycle per iteration, up to `MAX_ITERATIONS`, on work that would
never produce a commit.

The orchestrator loop (`sandcastle-orchestrator-loop.mts`) classifies each pipeline result through
`sandcastle-noop-issues.mts` as **completed** (commits to land), **no-op** (ran
clean, produced nothing), **blocked** (produced nothing because a `Blocked by`
issue is still open) or **failed** (threw — retried next iteration). A no-op
issue gets a comment and the `sandcastle:no-op` label, re-read every iteration,
so removing it takes effect mid-run. A blocked issue (the implementer names the
blocker in a `<blocked>` tag) gets a comment and no label, and runs again once
the blocker closes.

"Produced nothing" covers two shapes. The second is an implementer that
committed an approach and then reverted it: the branch _is_ ahead of `main` and
still has nothing to land. Commit counts cannot see that, so the classification
also asks whether the branch's net diff against `main` is empty, and the comment
says which of the two happened. The stranded-branch rescue below asks the same
question — an empty-diff branch never gets a PR, so nothing else would stop it
being rescued again every iteration.

It is **not closed**. "Nothing to do" can mean the work already landed, or that
the agent misread the task; closing would hide the second case. A human reads
the comment and decides:

```bash
gh issue close <ID>                                    # it really was already done
gh issue edit <ID> --remove-label "sandcastle:no-op"   # clarify it, then re-run
```

The label is created on first use. It deliberately does **not** use the `sc:`
prefix — that vocabulary is the model-override grammar, where an unknown role is
a hard error that would abort the next run before any sandbox started.

The **merge phase** asks the same question a third time, because it is the one
place where "nothing to land" can do real damage. Every PR body carries
`Closes #<ID>`, a pull request with zero file changes still merges, and GitHub
then closes an issue nobody resolved — hiding work instead of merely repeating
it. So `agent-docs/merge-prompt.md` Step 1b checks the net diff before it pushes
or opens anything, and takes the same comment-and-label exit; and the host-side
PR-queue loop declines to update, arm or merge a PR that changes no files, so it cannot
finish the job for one that got opened anyway.

## A refused host push

The host pushes each finished branch before the merge, and the pre-push gate
runs there. A branch it refuses **holds its issue**: kept from the merger (whose
push would meet the same gate), skipped by every later plan in the run, and
labelled `sandcastle:hold` with one comment naming the failed checks and the
branch. The run's closing summary lists it under `push failed — held`, apart
from no-ops. Fix the branch, push it from the host, then remove the label.

---

## Stranded branches

If the merge phase crashes mid-run (network drop, sandbox OOM), a branch may
be left ahead of `main` with no open PR. On the next run, the orchestrator
detects these via `collectStrandedIssues()` (in `sandcastle-stranded-branches
.mts`) and feeds them directly to the merger — no manual intervention needed
for the common case. A PR left open is landed before the first plan instead, by the
merge phase's queue, unless it is a draft or its issue is on `sandcastle:hold`. Any
other still open at the end is named in the closing summary, and the run exits 1.

If branches accumulate anyway:

1. Run `git branch | grep sandcastle/` to list them.
2. `gh issue view <ID>` — if the issue is **closed**, the branch is stale and
   can be deleted: `git branch -D sandcastle/issue-<ID>-*`.
3. If the issue is still open and the branch has commits ahead of `main`,
   re-run `pnpm sandcastle` — the rescue path will pick it up, unless those
   commits net to an empty diff, in which case it marks the issue
   `sandcastle:no-op` and leaves the branch in place for you to read.

---

## Runbook — red `main`

A red `main` halts wave dispatch — nothing is filed, `pnpm sandcastle` is not
run — until a fix or revert merges green. Fix the base first, always.
