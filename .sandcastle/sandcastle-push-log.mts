// One line per host push, in a file that outlives the terminal.
//
// The host push publishes a branch through the gate. What it printed reached
// only the terminal, so a run left alone overnight kept no record of which
// branches it published and which the gate refused.

import * as fs from 'node:fs';
import * as path from 'node:path';
import { type PushResult, failedGateChecks } from './sandcastle-push-hold.mts';

/** Relative to the checkout, beside the build-verify logs; gitignored. */
export const PUSH_LOG = '.sandcastle/logs/ci-trigger.log';

/** The gate checks that failed, or the push's last line when it failed outside the gate. */
export function pushFailureSummary(output: string): string {
  const checks = failedGateChecks(output);
  if (checks.length > 0) return `gate: ${checks.join(', ')}`;
  const last = output.trim().split('\n').at(-1)?.trim();
  return last || 'push failed';
}

/** ISO timestamp, branch, `ok` or `failed`, and on failure why. */
export function pushLogLine(at: Date, branch: string, result: PushResult): string {
  const outcome = result.ok ? 'ok' : `failed ${pushFailureSummary(result.output)}`;
  return `${at.toISOString()} ${branch} ${outcome}\n`;
}

/** Appends one push's outcome. A line that cannot be written never stops a push. */
export function recordPush(
  branch: string,
  result: PushResult,
  file: string = PUSH_LOG,
): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, pushLogLine(new Date(), branch, result));
  } catch (err) {
    console.warn(`  ⚠ could not write ${file}: ${(err as Error).message}`);
  }
}
