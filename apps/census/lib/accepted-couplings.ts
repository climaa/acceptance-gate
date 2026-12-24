/**
 * Hidden couplings someone has explained. fallow reports two files that change
 * in the same commits without an import as a refactoring target, and has no way
 * to ignore one pair: a `fallow-ignore` marker does not reach these targets, and
 * its only control is the global `health.changeCoupling` thresholds, which would
 * hide the real pairs too. So census drops what it records, never what fallow
 * reports: a pair accepted here leaves `refactorTargets`, the per-workspace
 * counts and the copy prompts, and every other target stays.
 *
 * A pair fallow no longer reports is stale, named as `configProblems` names its
 * problems. It is logged, never a stop: staleness is learned only after the
 * suites and fallow have run, so a stop would throw that run away, and a pair
 * falls under fallow's thresholds as the history grows without either file
 * changing, so a stop could fail a checkout nobody touched. A stale entry hides
 * nothing, since it matches no target; the log line asks for its removal.
 *
 * One pair needs no entry: a component, or its test, and the sheet of its name
 * beside it. Markup and the rules that style it change together by design, and
 * the import fallow misses is the stylesheet manifest's, which it does not follow.
 */
import { z } from 'zod';

import type { FallowReports } from './collect/health.ts';
import { readRecommendation } from './recommendation.ts';

const repoPath = z.string().min(1);
const WHY = 'a sentence that says why the two change together without an import';

/** One pair, in either order, and why the two change together without an import. */
export const acceptedCoupling = z.strictObject({
  paths: z.tuple([repoPath, repoPath]).refine(([a, b]) => a !== b, 'two different files'),
  reason: z.string({ error: WHY }).trim().min(1, WHY),
});

export type AcceptedCoupling = z.infer<typeof acceptedCoupling>;

/** This repository's pairs, which `DEFAULT_CONFIG` states. */
export const ACCEPTED_COUPLINGS: readonly AcceptedCoupling[] = [
  {
    paths: [
      'apps/e2e/steps/acceptance/fixtures.ts',
      'apps/e2e/scripts/suite-integrity.mjs',
    ],
    reason:
      'A new acceptance scenario adds its page-object fixture and raises EXPECTED_SCENARIOS in the same commit. The two share no code and no data: the count is written by hand on purpose, as the guard’s header explains, so an import would invent a dependency and there is no shared logic to move.',
  },
  {
    paths: ['apps/census/lib/gaps.ts', 'apps/census/lib/validate.ts'],
    reason:
      'A new kind of gap, or a new field that decides one, adds the rule that derives it and the rule that checks the recorded file in the same commit. What the two share is already in modules both import: measurement.ts, features.ts and layout-shift.ts. The validator does not call deriveGaps on purpose, since a check that reuses what it checks would agree with its mistakes.',
  },
];

type Target = NonNullable<FallowReports['health']['targets']>[number];

// fallow names the partner by the shortest end of its path that tells it apart,
// often its file name alone.
const isNamedBy = (path: string, partner: string) =>
  path === partner || path.endsWith(`/${partner}`);

/** Whether `target` is the hidden coupling between the two files of `pair`. */
function couples({ paths: [a, b] }: AcceptedCoupling, target: Target): boolean {
  const read = readRecommendation(target.recommendation);
  if (read.kind !== 'coupling') return false;
  return (
    (target.path === a && isNamedBy(b, read.partner)) ||
    (target.path === b && isNamedBy(a, read.partner))
  );
}

/**
 * fallow's reports without the coupling targets an accepted pair explains, and
 * each accepted pair it reported no coupling for, as `acceptedCouplings.<i>: …`.
 */
export function withoutAcceptedCouplings(
  reports: FallowReports,
  accepted: readonly AcceptedCoupling[],
): { reports: FallowReports; stale: string[] } {
  if (accepted.length === 0) return { reports, stale: [] };
  const targets = reports.health.targets ?? [];
  const stale = accepted.flatMap((pair, index) =>
    targets.some((t) => couples(pair, t))
      ? []
      : [
          `acceptedCouplings.${index}: fallow reports no hidden coupling between ${pair.paths[0]} and ${pair.paths[1]}`,
        ],
  );
  const kept = targets.filter((t) => !accepted.some((pair) => couples(pair, t)));
  return { reports: { ...reports, health: { ...reports.health, targets: kept } }, stale };
}

/** The sheet that styles a component, from the component's path or its test's. */
const ownSheet = (path: string) =>
  /\.tsx$/.test(path) ? path.replace(/(\.test)?\.tsx$/, '.css') : undefined;

/**
 * fallow's reports without the coupling targets between a component and its own
 * sheet. `has` says whether the checkout holds a path: fallow often names the
 * partner by its file name alone, which a sheet in another directory may share.
 */
export function withoutOwnSheetCouplings(
  reports: FallowReports,
  has: (path: string) => boolean,
): FallowReports {
  const { targets } = reports.health;
  if (targets === undefined) return reports;
  const kept = targets.filter((target) => {
    const sheet = ownSheet(target.path);
    if (sheet === undefined) return true;
    const read = readRecommendation(target.recommendation);
    return !(read.kind === 'coupling' && isNamedBy(sheet, read.partner) && has(sheet));
  });
  return { ...reports, health: { ...reports.health, targets: kept } };
}
