import { describe, expect, it } from 'vitest';

import type { Measurement } from '@/lib/measurement.ts';
import { targetAction, targetViews } from '@/lib/targets.ts';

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
