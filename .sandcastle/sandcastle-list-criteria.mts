// The merger's Step 2a: the checklist a PR's body takes from its issue.
//
//   node .sandcastle/sandcastle-list-criteria.mts <issue>
//
// Plain node and erasable TypeScript only, for the reason
// sandcastle-tick-criteria.mts gives in its header.
//
// Prints every criterion of the issue's body on stdout, one per line, word for
// word: the tick step matches the PR's boxes to the issue's by their text. No
// criteria prints nothing and exits 0; a body that cannot be read exits non-zero,
// so the merger can tell the two apart. Which boxes the diff satisfies is the
// merger's to decide (merge-prompt.md, Step 2a).

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { listIssueCriteria } from './sandcastle-issue-criteria.mts';
import {
  gh,
  PROCESS_OUTPUT,
  readIssueBody,
  type GhRunner,
  type TickOutput,
} from './sandcastle-tick-criteria.mts';

/** The whole command, given its arguments: answers the exit code. */
export function listCriteria(
  argv: readonly string[],
  run: GhRunner,
  output: TickOutput = PROCESS_OUTPUT,
): number {
  const issue = Number(argv[0]);
  if (!Number.isInteger(issue)) {
    output.err('usage: sandcastle-list-criteria.mts <issue>\n');
    return 2;
  }

  for (const line of listIssueCriteria(readIssueBody(issue, run)))
    output.out(`${line}\n`);
  return 0;
}

const invoked = process.argv[1] && realpathSync(process.argv[1]);
if (invoked === fileURLToPath(import.meta.url)) {
  process.exitCode = listCriteria(process.argv.slice(2), gh);
}
