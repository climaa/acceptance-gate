import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every route directory holds its own `loading.tsx`, rather than inheriting one
 * or having none (#933). The census counts a boundary in an ancestor as
 * `inherited`, so the file has to sit in the route's own directory, beside its
 * `page.tsx`.
 */
const APP = path.resolve(import.meta.dirname, '..', 'app');

const ROUTE_DIRECTORIES = [
  '.',
  'report/[id]',
  'report/[id]/compare/[key]',
  'set/[label]',
  'set/[label]/shot/[key]',
];

describe('route loading boundaries', () => {
  it.each(ROUTE_DIRECTORIES)('%s holds its own loading.tsx', (directory) => {
    const route = path.join(APP, directory);

    expect(existsSync(path.join(route, 'page.tsx'))).toBe(true);
    expect(existsSync(path.join(route, 'loading.tsx'))).toBe(true);
  });
});
