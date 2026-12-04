import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Which routes have a loading state, read from the file tree.
 *
 * A `loading.tsx` wraps its page, and every page below it, in a Suspense
 * boundary, and React's server renderer streams a large boundary's content
 * hidden (`<div hidden id="S:0">`), swapped in by a script (#997). So the routes
 * whose content must show without JavaScript have no `loading.tsx` in their
 * directory or in any directory above it under `app/`, route groups included;
 * census lists them in `noLoading`. The others keep their own (#933), beside
 * their `page.tsx`: the census counts one in an ancestor as `inherited`.
 */
const APP = path.resolve(import.meta.dirname, '..', 'app');

const OWN_LOADING = ['(home)', 'about', 'tags/[tag]'];

const NO_LOADING = ['blog', 'blog/[slug]', 'blog/page/[n]', 'changelog'];

/** `a/b/c` → `.`, `a`, `a/b`, `a/b/c`: the route's directory and each one above it. */
const selfAndAncestors = (directory: string) => {
  const segments = directory.split('/');
  return ['.', ...segments.map((_, i) => segments.slice(0, i + 1).join('/'))];
};

describe('route loading boundaries', () => {
  it.each(OWN_LOADING)('%s holds its own loading.tsx', (directory) => {
    const route = path.join(APP, directory);

    expect(existsSync(path.join(route, 'page.tsx'))).toBe(true);
    expect(existsSync(path.join(route, 'loading.tsx'))).toBe(true);
  });

  it.each(NO_LOADING)('%s renders with no loading.tsx above it', (directory) => {
    const wrapping = selfAndAncestors(directory).filter((dir) =>
      existsSync(path.join(APP, dir, 'loading.tsx')),
    );

    expect(existsSync(path.join(APP, directory, 'page.tsx'))).toBe(true);
    expect(wrapping).toEqual([]);
  });
});
