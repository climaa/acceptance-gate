import { describe, expect, it } from 'vitest';

import { DIMENSIONS } from '@/lib/measurement.ts';
import { dimensionHref } from '@/lib/filter.ts';
import nextConfig, { DIMENSION_QUERY_REDIRECT } from '../next.config.mjs';

/**
 * An address shared while a dimension was `/?dimension=<d>` still arrives at
 * the dimension's page. Next matches `has` values as anchored regular
 * expressions, so the rule is read here the way Next reads it.
 */
const { has, destination } = DIMENSION_QUERY_REDIRECT;
const [query] = has;
if (query === undefined) throw new Error('the redirect reads the query');
const value = new RegExp(`^${query.value}$`);

const landing = (asked: string): string | null => {
  const match = value.exec(asked);
  return match === null
    ? null
    : destination.replace(':dimension', match.groups!.dimension!);
};

describe('the old dimension query', () => {
  it.each(DIMENSIONS)('sends ?dimension=%s to that dimension’s page', (dimension) => {
    expect(landing(dimension)).toBe(dimensionHref(dimension));
  });

  it.each(['layers', 'all', '', 'codex'])('leaves ?dimension=%s on the home', (query) => {
    expect(landing(query)).toBeNull();
  });

  it('is a temporary redirect from the home, read from the query', () => {
    expect(DIMENSION_QUERY_REDIRECT).toMatchObject({
      source: '/',
      permanent: false,
      has: [{ type: 'query', key: 'dimension' }],
    });
  });

  it('is the first redirect the app declares', async () => {
    expect((await nextConfig.redirects?.())?.[0]).toEqual(DIMENSION_QUERY_REDIRECT);
  });
});
