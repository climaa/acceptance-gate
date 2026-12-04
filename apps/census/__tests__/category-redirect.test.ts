import { describe, expect, it } from 'vitest';

import { CATEGORIES } from '@/lib/measurement.ts';
import nextConfig, {
  CATEGORY_QUERY_REDIRECTS,
  DIMENSION_QUERY_REDIRECT,
} from '../next.config.mjs';

/**
 * An address shared while a category was `?category=<c>` still arrives at the
 * category's page. Next matches `has` values as anchored regular expressions,
 * so the rule is read here the way Next reads it.
 */
const [home, dimension] = CATEGORY_QUERY_REDIRECTS;
if (home === undefined || dimension === undefined) throw new Error('two redirects');

const landing = (rule: typeof home, asked: string): string | null => {
  const [query] = rule.has;
  const match = new RegExp(`^${query!.value}$`).exec(asked);
  return match === null
    ? null
    : rule.destination.replace(':category', match.groups!.category!);
};

describe('the old category query', () => {
  it.each(CATEGORIES)('sends /?category=%s to that category’s page', (category) => {
    expect(landing(home, category)).toBe(`/category/${category}`);
  });

  it.each(CATEGORIES)(
    'sends a dimension’s ?category=%s to that category’s page of it',
    (category) => {
      expect(landing(dimension, category)).toBe(
        `/dimension/:dimension/category/${category}`,
      );
    },
  );

  it.each(['all', 'tools', '', 'appsx'])('leaves ?category=%s where it is', (query) => {
    expect(landing(home, query)).toBeNull();
    expect(landing(dimension, query)).toBeNull();
  });

  it('reads the query on the home and on a real dimension’s page, temporarily', () => {
    expect(CATEGORY_QUERY_REDIRECTS).toMatchObject([
      { source: '/', permanent: false, has: [{ type: 'query', key: 'category' }] },
      {
        source: '/dimension/:dimension(code|visual|acceptance|health)',
        permanent: false,
        has: [{ type: 'query', key: 'category' }],
      },
    ]);
  });

  it('comes after the dimension’s redirect, so an address with both arrives in two steps', async () => {
    expect(await nextConfig.redirects?.()).toEqual([
      DIMENSION_QUERY_REDIRECT,
      ...CATEGORY_QUERY_REDIRECTS,
    ]);
  });
});
