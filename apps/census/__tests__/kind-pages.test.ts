import { describe, expect, it } from 'vitest';

import { DEAD_PAGES } from '@/lib/dead-code-pages.ts';

const PARENT = '/dimension/health/dead-code';

describe('kindPages', () => {
  it.each([
    [PARENT, ['Health', 'Dead code']],
    [`${PARENT}/exports`, ['Health', 'Dead code', 'Exports']],
    [`${PARENT}/everything`, undefined],
    [`${PARENT}/exports/more`, undefined],
    [`${PARENT}s`, undefined],
    ['/dimension/health', undefined],
  ])('crumbs %s as %o', (pathname, crumbs) => {
    // Act
    const labels = DEAD_PAGES.crumbsAt(pathname)?.map((c) => c.label);

    // Assert
    expect(labels).toEqual(crumbs);
  });
});
