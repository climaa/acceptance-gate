import { describe, expect, it } from 'vitest';

import { exemptFromLoading, FEATURE_MAP } from '@/lib/features.ts';
import { statesOf } from '@/lib/overview.ts';
import { sample } from './sample';

describe('the sample, read under the map it was measured with', () => {
  it('applies no loading exemption declared since it was measured', () => {
    // Arrange: today's map exempts a route the sample also has, by name.
    const { measurement, map } = sample();
    expect(exemptFromLoading(FEATURE_MAP, 'apps/blog', '/changelog')).toBe(true);

    // Act
    const blog = statesOf(measurement, map).withoutLoading.find((w) => w.app === 'blog');

    // Assert
    expect(map.noLoading).toBeUndefined();
    expect(blog?.routes).toContain('/changelog');
  });

  it('keeps the apps and features of the map, which the validator read it against', () => {
    const { map } = sample();

    expect(map.apps).toBe(FEATURE_MAP.apps);
    expect(map.features).toBe(FEATURE_MAP.features);
  });
});

describe('this repository’s routes without a loading state', () => {
  it.each(['/blog', '/blog/[slug]', '/blog/page/[n]', '/changelog'])(
    'exempts the blog’s %s, which renders without JavaScript',
    (route) => {
      expect(exemptFromLoading(FEATURE_MAP, 'apps/blog', route)).toBe(true);
    },
  );

  it.each(['/', '/about', '/tags/[tag]'])(
    'keeps the blog’s %s, which has a loading state of its own',
    (route) => {
      expect(exemptFromLoading(FEATURE_MAP, 'apps/blog', route)).toBe(false);
    },
  );
});
