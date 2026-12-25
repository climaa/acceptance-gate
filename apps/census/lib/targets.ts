import { couplingsWithin } from './accepted-couplings.ts';
import { targetPrompt } from './gap-prompt.ts';
import { blobHref } from './links.ts';
import { readRecommendation } from './recommendation.ts';
import type { Measurement } from './measurement.ts';
import { counted } from './words.ts';

type RefactorTarget = Measurement['health']['refactorTargets'][number];

export interface TargetView {
  path: string;
  href: string;
  /** What fallow recommends; empty when the measurement recorded none. */
  action: string;
  effort: string;
  priority: number;
  /** The SuperClaude command the row's copy button hands out. */
  prompt: string;
}

/**
 * fallow's recommendation as the row reads it: the advice without the evidence
 * around it (`Remove 5 unused exports to reduce surface area (100% dead)` →
 * `remove 5 unused exports`). A sentence it does not know loses only its
 * parentheses and a closing "to reduce surface area".
 */
export function targetAction(recommendation: string | undefined): string {
  const read = readRecommendation(recommendation);
  switch (read.kind) {
    case 'none':
      return '';
    case 'unused-exports':
      return `remove ${counted(read.count, 'unused export')}`;
    case 'coupling':
      return 'make a hidden coupling explicit';
    case 'split':
      return `split high-impact file, ${read.dependents} dependents amplify every change`;
    case 'untested':
      return 'add tests before modifying';
    case 'other': {
      const advice = read.text
        .replace(/ \([^)]*\)/g, '')
        .replace(/ to reduce surface area$/, '');
      return advice.charAt(0).toLowerCase() + advice.slice(1);
    }
  }
}

/** A pair of files that change together on purpose, as a page lists it. */
export interface AcceptedView {
  files: { path: string; href: string }[];
  reason: string;
}

/** The accepted couplings with a file `within` holds; every one unless told. */
export const acceptedViews = (
  m: Measurement,
  within: (path: string) => boolean = () => true,
): AcceptedView[] =>
  couplingsWithin(m.health.acceptedCouplings ?? [], within).map(({ paths, reason }) => ({
    files: paths.map((path) => ({ path, href: blobHref(m, path) })),
    reason,
  }));

/** The targets as both pages list them, costliest first. */
export function targetViews(
  m: Measurement,
  targets: readonly RefactorTarget[],
): TargetView[] {
  return [...targets]
    .sort((a, b) => b.priority - a.priority)
    .map((t) => ({
      path: t.path,
      href: blobHref(m, t.path),
      action: targetAction(t.recommendation),
      effort: t.effort,
      priority: t.priority,
      prompt: targetPrompt(t.path, t.recommendation),
    }));
}
