/**
 * Hidden couplings someone has explained. fallow reports two files that change
 * in the same commits without an import as a refactoring target, and has no way
 * to ignore one pair: a `fallow-ignore` marker does not reach these targets, and
 * its only control is the global `health.changeCoupling` thresholds, which would
 * hide the real pairs too. So census drops what it records, never what fallow
 * reports: a pair accepted here leaves `refactorTargets`, the per-workspace
 * counts and the copy prompts, and every other target stays. The pairs that
 * explained a target are recorded beside them with their reason, so a page can say
 * what it left out and why.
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
import { holds } from './workspace-path.ts';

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
      'A new acceptance scenario adds its fixture and raises the expected count, which is written by hand on purpose.',
  },
  {
    paths: ['apps/census/lib/gaps.ts', 'apps/census/lib/validate.ts'],
    reason:
      'A new kind of gap adds the rule that files it and the rule that checks it. The check does not import the first on purpose: it would agree with its mistakes.',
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
 * fallow's reports without the coupling targets an accepted pair explains, the
 * pairs that explained one, and each accepted pair it reported no coupling for, as
 * `acceptedCouplings.<i>: …`.
 */
export function withoutAcceptedCouplings(
  reports: FallowReports,
  accepted: readonly AcceptedCoupling[],
): { reports: FallowReports; explained: AcceptedCoupling[]; stale: string[] } {
  if (accepted.length === 0) return { reports, explained: [], stale: [] };
  const targets = reports.health.targets ?? [];
  const explained = accepted.filter((pair) => targets.some((t) => couples(pair, t)));
  const stale = accepted.flatMap((pair, index) =>
    explained.includes(pair)
      ? []
      : [
          `acceptedCouplings.${index}: fallow reports no hidden coupling between ${pair.paths[0]} and ${pair.paths[1]}`,
        ],
  );
  const kept = targets.filter((t) => !accepted.some((pair) => couples(pair, t)));
  return {
    reports: { ...reports, health: { ...reports.health, targets: kept } },
    explained,
    stale,
  };
}

/** The pairs with a file `within` holds: what a page kept to part of the repository lists. */
export const couplingsWithin = <C extends Pick<AcceptedCoupling, 'paths'>>(
  couplings: readonly C[],
  within: (path: string) => boolean,
): C[] => couplings.filter(({ paths }) => paths.some(within));

/**
 * The measurement's record of the pairs that explained a target, but for those
 * wholly in workspaces it leaves out; no field at all when there is none.
 */
export function acceptedField(
  explained: readonly AcceptedCoupling[],
  leftOut: readonly { path: string }[],
): { acceptedCouplings?: AcceptedCoupling[] } {
  const kept = couplingsWithin(
    explained,
    (path) => !leftOut.some((ws) => holds(ws.path, path)),
  );
  return kept.length === 0 ? {} : { acceptedCouplings: kept };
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
