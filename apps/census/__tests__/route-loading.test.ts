import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { exemptFromLoading, FEATURE_MAP } from '@/lib/features.ts';

/**
 * No census route has a loading state, read from the file tree.
 *
 * A `loading.tsx` wraps its page, and every page below it, in a Suspense
 * boundary, and React's server renderer streams a large boundary's content
 * hidden (`<div hidden id="S:0">`), swapped in by a script (#997, #1016). A
 * census page is a report read by people and by tools that run no script, so
 * no route has a `loading.tsx` in its directory or in any directory above it
 * under `app/`, and each is declared in `noLoading` so census does not file its
 * own routes as loading gaps.
 */
const APP = path.resolve(import.meta.dirname, '..', 'app');

/** Each route's directory under `app/`, and the route as `routeStates` writes it. */
const ROUTES = [
  ['.', '/'],
  ['[workspace]', '/[workspace]'],
  ['category/[category]', '/category/[category]'],
  ['dimension/[dimension]', '/dimension/[dimension]'],
  [
    'dimension/[dimension]/category/[category]',
    '/dimension/[dimension]/category/[category]',
  ],
  ['dimension/health/dead-code', '/dimension/health/dead-code'],
  ['dimension/health/dead-code/[kind]', '/dimension/health/dead-code/[kind]'],
  ['dimension/health/styling', '/dimension/health/styling'],
  ['dimension/health/styling/[kind]', '/dimension/health/styling/[kind]'],
] as const;

/** `a/b` → `.`, `a`, `a/b`: the route's directory and each one above it. */
const selfAndAncestors = (directory: string) => {
  const segments = directory === '.' ? [] : directory.split('/');
  return ['.', ...segments.map((_, i) => segments.slice(0, i + 1).join('/'))];
};

describe('route loading boundaries', () => {
  it.each(ROUTES)('%s renders with no loading.tsx above it', (directory) => {
    const wrapping = selfAndAncestors(directory).filter((dir) =>
      existsSync(path.join(APP, dir, 'loading.tsx')),
    );

    expect(existsSync(path.join(APP, directory, 'page.tsx'))).toBe(true);
    expect(wrapping).toEqual([]);
  });

  it.each(ROUTES)('%s is declared exempt from a loading state', (_, route) => {
    const exempt = exemptFromLoading(FEATURE_MAP, 'apps/census', route);

    expect(exempt).toBe(true);
  });
});
