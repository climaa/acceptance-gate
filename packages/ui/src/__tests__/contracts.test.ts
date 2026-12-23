import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { captureContract, stylesheetContract, viewportContract } from '../contracts';

const SRC = resolve(import.meta.dirname, '..');

captureContract(SRC);
viewportContract(SRC);
stylesheetContract({
  src: SRC,
  sourceOrderOverrides: [['.ds-site-header__brand', '.ds-link']],
  expectedLoops: {
    // The shimmer sweeping a placeholder that stands in for content still loading.
    'atoms/Skeleton/Skeleton.css': '.ds-skeleton',
    // The ring turning while a job the console started is still running.
    'atoms/Spinner/Spinner.css': '.ds-spinner',
  },
});

/**
 * The shared sheets' own rule, and only theirs: a repository's `ui-extend` may read
 * `--color-accent-fg`, since it knows what its own tokens mean by it.
 *
 * Regression: one child's is the text on the solid accent, and read here it painted white
 * on that child's tint.
 */
describe('the accent foreground', () => {
  it('is read by no shared sheet, since each repository means it differently', () => {
    // Arrange
    const sheets = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
      (entry) => entry.endsWith('.css'),
    );

    // Act
    const readers = sheets.filter((sheet) =>
      readFileSync(join(SRC, sheet), 'utf8').includes('var(--color-accent-fg'),
    );

    // Assert
    expect(sheets.length).toBeGreaterThan(0);
    expect(readers).toEqual([]);
  });
});
