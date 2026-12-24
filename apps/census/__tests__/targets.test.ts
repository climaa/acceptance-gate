import { describe, expect, it } from 'vitest';

import type { Measurement } from '@/lib/measurement.ts';
import { acceptedViews, targetAction, targetViews } from '@/lib/targets.ts';

describe('targetAction', () => {
  it.each([
    [
      '3 complex functions lack test coverage path, add tests before modifying',
      'add tests before modifying',
    ],
    [
      'Remove 5 unused exports to reduce surface area (100% dead)',
      'remove 5 unused exports',
    ],
    [
      'Remove 1 unused export to reduce surface area (25% dead)',
      'remove 1 unused export',
    ],
    [
      'Changes with DashboardTemplate.tsx in 6 commits (50% coupling) without an import, make the dependency explicit or move the shared logic into one module',
      'make a hidden coupling explicit',
    ],
    [
      'Split high-impact file (412 LOC), 5 dependents amplify every change',
      'split high-impact file, 5 dependents amplify every change',
    ],
    [
      'Extract joinProblems (cognitive: 32) in 850-LOC file into smaller functions',
      'extract joinProblems in 850-LOC file into smaller functions',
    ],
    ['Remove 3 unused types to reduce surface area (40% dead)', 'remove 3 unused types'],
    ['Break the cycle', 'break the cycle'],
  ])('reads %j as %j', (recommendation, action) => {
    // Arrange & Act
    const read = targetAction(recommendation);

    // Assert
    expect(read).toBe(action);
  });

  it('is empty without a recommendation', () => {
    // Arrange & Act
    const read = targetAction(undefined);

    // Assert
    expect(read).toBe('');
  });
});

describe('targetViews', () => {
  it("keeps the file a hidden coupling pairs with in the prompt, though the row's action drops it", () => {
    // Arrange
    const m = { repo: 'climaa/acceptance-gate', commit: 'abc123' } as Measurement;
    const target = {
      path: 'apps/census/components/HomeSections.tsx',
      priority: 34.9,
      effort: 'medium',
      recommendation:
        'Changes with globals.css in 21 commits (59% coupling) without an import, make the dependency explicit or move the shared logic into one module',
    };

    // Act
    const [view] = targetViews(m, [target]);

    // Assert
    expect(view?.action).toBe('make a hidden coupling explicit');
    expect(view?.prompt).toContain(
      'it changed with a file named globals.css in 21 commits (59%)',
    );
  });
});

describe('acceptedViews', () => {
  const pair = (a: string, b: string) => ({
    paths: [a, b] as [string, string],
    reason: `Why ${a}.`,
  });
  const recorded = (acceptedCouplings?: ReturnType<typeof pair>[]) =>
    ({
      repo: 'climaa/acceptance-gate',
      commit: 'abc123',
      health: { acceptedCouplings },
    }) as unknown as Measurement;

  it('lists the pairs with a file the page holds, each file linked at the measured commit', () => {
    // Arrange
    const m = recorded([
      pair('apps/web/a.ts', 'scripts/b.mjs'),
      pair('x/c.ts', 'x/d.ts'),
    ]);

    // Act
    const views = acceptedViews(m, (path) => path.startsWith('scripts/'));

    // Assert
    const blob = 'https://github.com/climaa/acceptance-gate/blob/abc123';
    expect(views).toEqual([
      {
        files: [
          { path: 'apps/web/a.ts', href: `${blob}/apps/web/a.ts` },
          { path: 'scripts/b.mjs', href: `${blob}/scripts/b.mjs` },
        ],
        reason: 'Why apps/web/a.ts.',
      },
    ]);
  });

  it('is empty for a measurement written before the pairs were recorded', () => {
    // Arrange & Act & Assert
    expect(acceptedViews(recorded())).toEqual([]);
  });
});
