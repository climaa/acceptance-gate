## Step 3 — Enable auto-merge

First let GitHub finish computing the PR's mergeability. Right after
`gh pr create` it reports `UNKNOWN`, and `--auto` then tries to _arm_
auto-merge instead of merging. The arming can be lost at that point, which
stranded two PRs on 5 Oct 2026.

```bash
for i in $(seq 1 10); do
  MERGE_STATE=$(gh pr view <PR_NUMBER> --json mergeStateStatus --jq '.mergeStateStatus')
  [ "$MERGE_STATE" != "UNKNOWN" ] && break
  sleep 3
done
gh pr merge <PR_NUMBER> <MERGE_FLAG> --auto
```

On a PR that is already `CLEAN`, this merges at once. On one whose checks are
still running, it queues the merge for when they pass.

---

## Step 4 — Wait for the PR to merge, updating it when it falls behind

`main` requires branches to be **up to date** before merging
(`required_status_checks.strict: true`). Auto-merge waits for checks but never
updates a stale branch, so every PR that was open when a sibling merged is now
`BEHIND` and will sit there forever. Poll both the state and the merge state,
and update the branch whenever it goes `BEHIND` — the checks re-run and
auto-merge lands the PR on its own.

Poll every 30 seconds, hard cap of 40 polls (≈ 20 minutes):

```bash
PR_STATE="OPEN"
for i in $(seq 1 40); do
  PR_STATE=$(gh pr view <PR_NUMBER> --json state --jq '.state')
  if [ "$PR_STATE" = "MERGED" ] || [ "$PR_STATE" = "CLOSED" ]; then break; fi
  MERGE_STATE=$(gh pr view <PR_NUMBER> --json mergeStateStatus --jq '.mergeStateStatus')
  ARMED=$(gh pr view <PR_NUMBER> --json autoMergeRequest --jq '.autoMergeRequest != null')
  echo "poll $i: state=$PR_STATE merge_state=$MERGE_STATE armed=$ARMED"
  case "$MERGE_STATE" in
    BEHIND) gh pr update-branch <PR_NUMBER> || echo "update-branch failed; retrying next poll" ;;
    DIRTY) echo "PR <PR_NUMBER> has a real conflict — leaving it for a human"; break ;;
    CLEAN|HAS_HOOKS|UNSTABLE)
      if [ "$ARMED" = "false" ]; then
        gh pr merge <PR_NUMBER> <MERGE_FLAG> --auto || echo "merge failed; retrying next poll"
      fi ;;
  esac
  sleep 30
done
```

- `BEHIND` → `gh pr update-branch`, then keep polling. Do **not** re-run
  `gh pr merge --auto` unless the arming was actually lost; updating the branch
  does not clear it.
- `DIRTY` → a genuine conflict. **Do not resolve it, do not rebase, do not merge
  `main` locally.** Break out of the poll loop and take the not-merged path in
  Step 5. After you exit, the host-side queue resolves one kind of conflict
  itself: a branch and `main` that both only added lines to `CHANGELOG.md`. It
  merges `main` in, keeps both entries and pushes from the host through the
  gate. Every other conflict, and any edited line even in `CHANGELOG.md`, stays
  a human's.
- `CLEAN` (or `HAS_HOOKS`, `UNSTABLE`) **with no auto-merge armed** → the
  arming was lost, or never took (see Step 3). Nothing else will merge it, so
  run `gh pr merge <MERGE_FLAG> --auto` again: on a mergeable PR it merges at once.
  Once armed, a `CLEAN` PR is GitHub's to land; leave it.
- Anything else (`BLOCKED`, `UNKNOWN`) → checks are still running or GitHub
  has not computed mergeability yet. Keep polling; there is nothing to fix.

The orchestrator runs the same reconciliation host-side after you finish
(`sandcastle-pr-queue.mts`), so a PR you leave open and up to date still lands.
That is a backstop, not a reason to skip this step: only you close the issue.
