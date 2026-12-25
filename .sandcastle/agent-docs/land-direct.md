## Step 3 — Merge the PR

This repository has no auto-merge and no check to wait for: the gate already ran
on the host before the branch reached GitHub. The merge is yours to make,
directly. Never pass `--auto`: a request to arm auto-merge where it is not allowed
is refused and silently lost, which stranded two PRs on 5 Oct 2026.

First let GitHub finish computing the PR's mergeability. Right after
`gh pr create` it reports `UNKNOWN`, and a merge asked of a PR GitHub has not
finished looking at is the request that gets lost.

```bash
for i in $(seq 1 10); do
  MERGE_STATE=$(gh pr view <PR_NUMBER> --json mergeStateStatus --jq '.mergeStateStatus')
  [ "$MERGE_STATE" != "UNKNOWN" ] && break
  sleep 3
done
echo "merge_state=$MERGE_STATE"
case "$MERGE_STATE" in
  DIRTY) echo "PR <PR_NUMBER> has a real conflict — leaving it for a human" ;;
  *) gh pr merge <PR_NUMBER> <MERGE_FLAG> || echo "merge failed; see Step 4" ;;
esac
```

- `DIRTY` → a genuine conflict. **Do not resolve it, do not rebase, do not merge
  `main` locally.** Go to Step 4, which will read `OPEN`, and take the not-merged
  path in Step 5. After you exit, the host-side queue resolves one kind of conflict
  itself (Step 4); every other one is a human's.
- Anything else → merge. `BEHIND` is no obstacle here: nothing requires an
  up-to-date branch, so do **not** run `gh pr update-branch`.

---

## Step 4 — Confirm the PR merged

The merge is synchronous, so the PR reads `MERGED` on the next view. Confirm it
rather than assume it: GitHub can take a few seconds to show the merge, and a
refused one leaves the PR `OPEN`, which Step 5 handles.

```bash
PR_STATE="OPEN"
for i in $(seq 1 10); do
  PR_STATE=$(gh pr view <PR_NUMBER> --json state --jq '.state')
  echo "poll $i: state=$PR_STATE"
  if [ "$PR_STATE" = "MERGED" ] || [ "$PR_STATE" = "CLOSED" ]; then break; fi
  sleep 3
done
```

Do not retry the merge inside this loop, and do not improvise if it stays `OPEN`.
After you finish, the orchestrator merges an open, non-empty PR of this run the
same way (`sandcastle-pr-queue.mts`). A `DIRTY` one it first tries to resolve, for
one kind of conflict only: a branch and `main` that both only added lines to
`CHANGELOG.md`. It merges `main` in, keeps both entries and pushes from the host
through the gate. Every other conflict stays a human's. That is a backstop, not a
reason to skip Step 3: only you close the issue.
