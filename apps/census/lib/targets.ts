import { targetPrompt } from './gap-prompt.ts';
import { blobHref } from './links.ts';
import { readRecommendation } from './recommendation.ts';
import type { Measurement } from './measurement.ts';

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

/** `export` or `exports`, as many as there are. */
const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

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
      return `remove ${plural(read.count, 'unused export')}`;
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
