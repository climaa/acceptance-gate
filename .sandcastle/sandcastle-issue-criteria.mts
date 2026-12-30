// An issue's criteria: listing them for the PR, and ticking them from the PR
// that merged it.
//
// A criterion is any checkbox line of the body, whatever its heading: issues put
// theirs under "Task", "Done when" or "Acceptance" as often as under
// "Acceptance criteria". A box in a fenced code block is an example, and one
// under "Out of scope" is work not asked for, so neither is a criterion, in the
// issue's body or in the PR's.
//
// The merger used to run `sed 's/- \[ \]/- [x]/g'` over the issue body once
// the PR merged, which ticked every box — including one the PR body left open
// and marked `(needs human verification)` (merge-prompt.md, Step 2a). The
// issue then read as fully verified when nobody had verified it (#645 → #667).
//
// The rule now: an issue box is ticked only when the merged PR's body ticks
// the same criterion. A criterion the PR left open, or carried with
// `(needs human verification)`, stays open in the issue with one annotation
// naming the PR. A box with no matching PR line is left exactly as it is.
//
// Pure on purpose, like sandcastle-push-hold.mts: the `gh` wiring lives in
// sandcastle-list-criteria.mts and sandcastle-tick-criteria.mts, which the
// merger runs.

const CHECKBOX = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+)(.*?)\s*$/;
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*))?$/;
const OUT_OF_SCOPE = /\bout[ -]of[ -]scope\b/i;
// A fence may open on a list item's own line; it never closes on one.
const FENCE_OPEN = /^\s*(?:(?:[-*+]|\d+[.)])\s+)*(`{3,}(?=[^`]*$)|~{3,})/;
const FENCE_CLOSE = /^\s*(`{3,}|~{3,})\s*$/;
const NEEDS_HUMAN = /\(needs human verification[^)]*\)/i;

function withoutNeedsHuman(text: string): string {
  return text.replace(new RegExp(NEEDS_HUMAN.source, 'gi'), '');
}

type Checkbox = { prefix: string; ticked: boolean; middle: string; text: string };

function parseCheckbox(line: string): Checkbox | null {
  const m = CHECKBOX.exec(line);
  if (!m) return null;
  return { prefix: m[1]!, ticked: m[2] !== ' ', middle: m[3]!, text: m[4]! };
}

/** A criterion's identity: its text without annotations, whitespace or case. */
function criterionKey(text: string): string {
  return withoutNeedsHuman(text).replace(/\s+/g, ' ').trim().toLowerCase();
}

/** The fence still open after this line, or null when the line is outside one. */
function fenceAfter(line: string, open: string | null): string | null {
  if (open === null) return FENCE_OPEN.exec(line)?.[1] ?? null;
  return FENCE_CLOSE.exec(line)?.[1]?.startsWith(open) ? null : open;
}

/** Each line of the body beside the criterion it holds, or null when it holds none. */
function readCriteria(body: string): { line: string; box: Checkbox | null }[] {
  let fence: string | null = null;
  // The level of the "Out of scope" heading being read under; 0 is none.
  let outOfScope = 0;
  return body.split(/\r?\n/).map((line) => {
    const wasFenced = fence !== null;
    fence = fenceAfter(line, fence);
    if (wasFenced || fence !== null) return { line, box: null };

    const heading = HEADING.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      // A deeper heading is still inside the section; one as high ends it.
      if (outOfScope === 0 || level <= outOfScope)
        outOfScope = OUT_OF_SCOPE.test(heading[2] ?? '') ? level : 0;
    }
    const box = outOfScope === 0 ? parseCheckbox(line) : null;
    return { line, box: box && criterionKey(box.text) ? box : null };
  });
}

/** The issue's criteria as its body writes them, in order: the PR's checklist. */
export function listIssueCriteria(issueBody: string): string[] {
  return readCriteria(issueBody).flatMap(({ line, box }) => (box ? [line] : []));
}

/**
 * Whether the PR ticked the criterion as verified, keyed by criterionKey. Two
 * headings may hold the same words: one of them left open leaves both open.
 */
function prVerdicts(prBody: string): Map<string, boolean> {
  const verdicts = new Map<string, boolean>();
  for (const { box } of readCriteria(prBody)) {
    if (!box) continue;
    const key = criterionKey(box.text);
    const verified = box.ticked && !NEEDS_HUMAN.test(box.text);
    verdicts.set(key, verified && verdicts.get(key) !== false);
  }
  return verdicts;
}

export type TickResult = {
  /** The issue body to write back. Equal to the input when nothing changed. */
  body: string;
  /** Issue criteria the PR left for a human, as written in the issue. */
  leftOpen: string[];
};

/**
 * The issue body with every box ticked that the merged PR ticked, and every
 * box the PR left open annotated ` (needs human verification — #<pr>)` once.
 * Running it again on its own output changes nothing.
 */
export function tickIssueCriteria(
  issueBody: string,
  prBody: string,
  pr: number,
): TickResult {
  const verdicts = prVerdicts(prBody);
  const leftOpen: string[] = [];
  const criteria = readCriteria(issueBody);
  const lines = issueBody.split('\n').map((raw, index) => {
    // GitHub keeps a body's CRLF line ends; the box was read without its CR.
    const cr = raw.endsWith('\r') ? '\r' : '';
    const box = criteria[index]!.box;
    if (!box || box.ticked) return raw;
    const verified = verdicts.get(criterionKey(box.text));
    if (verified === undefined) return raw;
    if (verified) return `${box.prefix}x${box.middle}${box.text}${cr}`;
    leftOpen.push(withoutNeedsHuman(box.text).trim());
    if (NEEDS_HUMAN.test(box.text)) return raw;
    return `${box.prefix} ${box.middle}${box.text} (needs human verification — #${pr})${cr}`;
  });
  return { body: lines.join('\n'), leftOpen };
}

/** The comment the merger closes the issue with. */
export function closingComment(prUrl: string, leftOpen: readonly string[]): string {
  const merged = `Merged via PR ${prUrl}. Completed by Sandcastle.`;
  if (leftOpen.length === 0) return merged;
  const list = leftOpen.map((text) => `- [ ] ${text}`).join('\n');
  return `${merged}\n\nThe PR left these acceptance criteria for a human to verify, so they stay open:\n\n${list}`;
}
