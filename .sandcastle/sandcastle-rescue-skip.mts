// Stale-branch rules for the stranded-branch rescue.
//
// The rescue used to push any branch ahead of base. A branch nine days old,
// forked from an old main, became a PR that conflicted with main; a human
// closed it and deleted the branch, and the next run opened a second one at the
// same commit. The merge queue cannot resolve a conflict, so each such PR is
// work for a human that the rescue created. Two shapes are refused here:
//
// - `conflicts`: the branch does not merge cleanly into the current base.
// - `closed-pr`: a PR for the same issue was closed unmerged, which is a human
//   saying no to that work.
//
// Each refusal is a log line and one issue comment. The comment carries a
// marker naming the branch, the rule and the tip, so a later run that finds the
// same branch at the same tip says nothing new; a new tip gets a new comment.
//
// Pure, and imports nothing: the shelling-out lives in sandcastle-git.mts.

export type RescueSkipReason = 'conflicts' | 'closed-pr';

export type RescueSkip = { reason: RescueSkipReason; detail: string };

/** One row of `gh pr list --json number,headRefName,mergedAt`. */
export type ClosedPr = { number: number; headRefName: string; mergedAt: string | null };

// Branch grammar of agent-docs/plan-prompt.md: `sandcastle/issue-{id}-{slug}`.
const ISSUE_BRANCH_RE = /^sandcastle\/issue-(\d+)-/;

/**
 * The PR, among closed ones, that was opened for issue `id` from a sandcastle
 * branch and closed without merging; null when there is none. `gh pr list
 * --state closed` returns merged PRs too, which is why `mergedAt` is read.
 */
export function closedUnmergedPrFor(prs: readonly ClosedPr[], id: string): number | null {
  const hit = prs.find(
    (pr) => pr.mergedAt === null && ISSUE_BRANCH_RE.exec(pr.headRefName)?.[1] === id,
  );
  return hit ? hit.number : null;
}

/**
 * `gh pr list --json number,headRefName,mergedAt` output, or [] when it cannot
 * be read. An unreadable list is no evidence of a closed PR.
 */
export function parseClosedPrs(stdout: string): ClosedPr[] {
  try {
    const parsed: unknown = JSON.parse(stdout);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (pr): pr is ClosedPr =>
          typeof pr === 'object' &&
          pr !== null &&
          typeof (pr as ClosedPr).number === 'number' &&
          typeof (pr as ClosedPr).headRefName === 'string',
      )
      .map((pr) => ({ ...pr, mergedAt: pr.mergedAt ?? null }));
  } catch {
    return [];
  }
}

/** The hidden line that lets a later run recognise a comment it already posted. */
export function rescueSkipMarker(
  branch: string,
  reason: RescueSkipReason,
  tip: string | null,
): string {
  return `<!-- sandcastle:rescue-skip branch=${branch} reason=${reason} tip=${tip ?? 'unknown'} -->`;
}

/** Whether one of the issue's comments already carries `marker`. */
export function alreadyCommented(bodies: readonly string[], marker: string): boolean {
  return bodies.some((body) => body.includes(marker));
}

/** The comment the rescue leaves on the issue when it refuses its branch. */
export function rescueSkipComment(input: {
  id: string;
  branch: string;
  tip: string | null;
  skip: RescueSkip;
}): string {
  const { id, branch, tip, skip } = input;
  const next =
    skip.reason === 'conflicts'
      ? `Rebase \`${branch}\` onto the base branch, or delete it locally so the next run re-implements #${id} from the current base.`
      : `Delete \`${branch}\` locally if #${id} should be re-implemented from the current base; the rescue will not open another PR for it.`;
  return [
    rescueSkipMarker(branch, skip.reason, tip),
    `The stranded-branch rescue skipped \`${branch}\`${tip ? ` at \`${tip.slice(0, 12)}\`` : ''}: ${skip.detail}.`,
    '',
    next,
  ].join('\n');
}
