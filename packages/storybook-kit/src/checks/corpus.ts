import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

import { APP_ROOTS, tierOf } from '@gate/visual-diff/policy';

import { globsOf, repoOf, type StorybookUnderTest } from './app';

/**
 * Where a story is allowed to live, and why the answer is not "anywhere
 * Storybook indexes it".
 *
 * The differ files a baseline under the tier it reads out of the story's
 * `importPath`. `tierOf` returns `null` for a path outside
 * `packages/{ui,ui-extend}/src/<tier>/` and the policy's `APP_ROOTS` (its `screens`),
 * and `variantsOf` throws `IndexError` rather than
 * shoot it under a layer it is not in — which `commands.mjs` maps to
 * `EXIT.broken`. So a single `.stories.tsx` glob pointing anywhere else does not
 * cost that story its baseline; it costs the run its verdict, and every
 * committed variant reports unverified.
 *
 * That failure is real but it lands in the wrong place: in the visual-diff job,
 * as exit 2, with a message about `index.json`. These cases move it into `test`,
 * where it names the offending glob and fails in a required check.
 *
 * The `.mdx` glob is deliberately exempt and not an oversight: docs are indexed
 * as `type: 'docs'` and `planCaptures` drops them before any tier is asked for.
 */
export function checkCorpus(storybook: StorybookUnderTest) {
  const repo = repoOf(storybook);
  const globs = globsOf(storybook);
  const corpus = ['ui', 'ui-extend'].map((name) =>
    path.join(repo, 'packages', name, 'src'),
  );

  describe('story globs', () => {
    it.each(globs)('$glob points at a real directory', ({ root }) => {
      // Arrange & Act
      const found = fs.existsSync(root) && fs.statSync(root).isDirectory();

      // Assert
      expect(found).toBe(true);
    });

    it.each(corpus)('collect the design system from %s', (home) => {
      // Arrange & Act
      const roots = globs.map(({ root }) => root);

      // Assert
      expect(roots).toContain(home);
    });
  });

  describe('the corpus boundary', () => {
    const screens = APP_ROOTS.map((root) => path.join(repo, ...root));
    const stories = globs.filter(({ glob }) => glob.endsWith('.stories.tsx'));

    // Without this, every `it.each` below passes on an empty list the day the
    // suffix changes — approving silence instead of checking anything.
    it('finds story globs at all', () => {
      // Arrange & Act & Assert
      expect(stories.length).toBeGreaterThan(0);
    });

    it.each(stories)(
      '$glob resolves inside the tiered corpus or a screens root',
      ({ root }) => {
        // Arrange & Act
        const placed = [...corpus, ...screens].some((home) => root.startsWith(home));

        // Assert
        expect(placed).toBe(true);
      },
    );

    // Asserted against the differ rather than restated here. The rule belongs to
    // `tierOf`; if it ever stops refusing a path outside the corpus, this case
    // says so, instead of guarding a hazard that no longer exists.
    it.each([
      ['packages/ui/src/atoms/Badge/Badge.stories.tsx', 'atoms'],
      ['packages/ui-extend/src/atoms/Meter/Meter.stories.tsx', 'atoms'],
      [`${APP_ROOTS[0]?.join('/')}/_screens/Home.stories.tsx`, 'screens'],
      ['apps/storybook/src/RunPanel.stories.tsx', null],
      ['../e2e/features/Page.stories.tsx', null],
    ])('is the one tierOf enforces: %s', (file, expected) => {
      // Arrange & Act
      const tier = tierOf(file);

      // Assert
      expect(tier).toBe(expected);
    });

    // Exact equality, not a `toContain`: the point is that nothing but docs comes
    // from this directory, which a containment check would not notice.
    it('collects docs, and only docs, from this app’s own src', () => {
      // Arrange & Act
      const own = globs.filter(({ root }) => root === path.join(storybook.appDir, 'src'));

      // Assert
      expect(own.map(({ glob }) => glob)).toEqual(['../src/**/*.mdx']);
    });
  });
}
