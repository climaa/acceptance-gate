import { describe, expect, it } from 'vitest';

import {
  bandOf,
  decideUrl,
  shiftVerdict,
  worseOf,
  type Reads,
  type SideNote,
  type UrlSides,
} from '@/lib/layout-shift.ts';
import {
  failed,
  reading,
  shiftOf,
  side,
  SLUG,
  slugShift,
  type Said,
} from './shift-samples';

/** One address from what each side said of it. */
const sides = (
  production: Said | undefined,
  local: Said | undefined,
  unreleased?: UrlSides['unreleased'],
): UrlSides => ({
  url: '/a',
  ...(production !== undefined && { production: reading('/a', production) }),
  ...(local !== undefined && { local: reading('/a', local) }),
  ...(unreleased && { unreleased }),
});

describe('bandOf', () => {
  it.each([
    [0, 'good'],
    [0.1, 'good'],
    [0.101, 'needs-work'],
    [0.25, 'needs-work'],
    [0.251, 'poor'],
  ] as const)('reads %s as %s', (value, band) => {
    // Act & Assert
    expect(bandOf(value)).toBe(band);
  });
});

describe('worseOf', () => {
  it.each([
    ['the phone', { mobile: 0.2, desktop: 0.1 }, 'mobile', 0.2],
    ['desktop', { mobile: 0.1, desktop: 0.2 }, 'desktop', 0.2],
    ['the phone when both read the same', { mobile: 0.2, desktop: 0.2 }, 'mobile', 0.2],
  ] as const)('is %s', (_what, read, viewport, value) => {
    // Act & Assert
    expect(worseOf(read)).toEqual({ viewport, value });
  });
});

const GOOD = 0.02;
const OVER = 0.15;
const LOST = 'timed out';

type Row = [
  production: Said | undefined,
  local: Said | undefined,
  unreleased: UrlSides['unreleased'],
  reads: Reads,
  gap: boolean,
  shown: 'production' | 'local' | undefined,
  note?: SideNote,
];

describe('decideUrl', () => {
  it.each<Row>([
    [GOOD, undefined, 'none', 'good', false, 'production'],
    [GOOD, 0.03, 'some', 'good', false, 'local'],
    [GOOD, 0.03, 'unknown', 'good', false, 'local'],
    [GOOD, OVER, 'some', 'worse-if-released', true, 'local'],
    [GOOD, OVER, 'unknown', 'local-differs', true, 'local'],
    [OVER, undefined, 'none', 'over', true, 'production'],
    [OVER, 0.2, 'some', 'over', true, 'local'],
    [OVER, 0.2, 'unknown', 'over', true, 'local'],
    [OVER, GOOD, 'some', 'fixed-not-released', false, 'local'],
    [OVER, GOOD, 'unknown', 'local-differs', true, 'production'],
    [GOOD, LOST, 'some', 'good', false, 'production', 'local-not-measured'],
    [OVER, LOST, 'some', 'over', true, 'production', 'local-not-measured'],
    [OVER, LOST, 'unknown', 'over', true, 'production', 'local-not-measured'],
    [GOOD, 'absent', 'some', 'removed-not-released', false, 'production'],
    [OVER, 'absent', 'some', 'removed-not-released', false, 'production'],
    [GOOD, 'absent', 'unknown', 'good', false, 'production', 'not-in-this-code'],
    [OVER, 'absent', 'unknown', 'over', true, 'production', 'not-in-this-code'],
    [LOST, GOOD, 'some', 'good', false, 'local', 'production-not-measured'],
    [LOST, OVER, 'unknown', 'over', true, 'local', 'production-not-measured'],
    [LOST, undefined, 'none', 'not-measured', false, undefined],
    [LOST, LOST, 'some', 'not-measured', false, undefined],
    [LOST, 'absent', 'some', 'not-measured', false, undefined, 'not-in-this-code'],
    ['absent', GOOD, 'some', 'new-not-released', false, 'local'],
    ['absent', OVER, 'some', 'new-not-released', true, 'local'],
    ['absent', LOST, 'some', 'new-not-released', false, undefined],
    [undefined, GOOD, undefined, 'good', false, 'local'],
    [undefined, OVER, undefined, 'over', true, 'local'],
    [undefined, LOST, undefined, 'not-measured', false, undefined],
  ])(
    'production %s, local %s, unreleased %s: %s, gap %s',
    (production, local, unreleased, reads, gap, shown, note) => {
      // Act
      const verdict = decideUrl(sides(production, local, unreleased));

      // Assert
      expect(verdict).toMatchObject({ reads, gap });
      expect(verdict.shown?.side).toBe(shown);
      expect(verdict.note).toBe(note);
    },
  );

  it('is no gap at exactly 0.1, and one just above it on either viewport', () => {
    // Act
    const gaps = [0.1, 0.101, [0, 0.101] as const].map(
      (said) => decideUrl(sides(said, undefined, 'none')).gap,
    );

    // Assert
    expect(gaps).toEqual([false, true, true]);
  });

  it("shows local's figures when both sides read the same, and keeps production's", () => {
    // Act
    const verdict = decideUrl(sides(0.12, 0.12, 'some'));

    // Assert
    expect(verdict.shown).toEqual({ side: 'local', read: reading('/a', 0.12) });
    expect(verdict.other).toEqual({ side: 'production', read: reading('/a', 0.12) });
  });

  it('keeps the reason of every side that gave no figure', () => {
    // Act
    const verdict = decideUrl(sides('answered 503', 'timed out', 'some'));

    // Assert
    expect(verdict.reasons).toEqual([
      { side: 'production', reason: 'answered 503' },
      { side: 'local', reason: 'timed out' },
    ]);
  });
});

/** The one route of a shift that has one. */
const onlyRoute = (shift: Parameters<typeof shiftVerdict>[0]) => {
  const { routes } = shiftVerdict(shift);
  expect(routes).toHaveLength(1);
  return routes[0]!;
};

describe('shiftVerdict, the addresses of one route', () => {
  it('has no gap when its one bad address is fixed and not released', () => {
    // Arrange
    const shift = slugShift({ '/blog/a': [0.173, 0.02], '/blog/b': [0, 0] });

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route.gap).toBe(false);
    expect(route.shown).toMatchObject({ url: '/blog/a', reads: 'fixed-not-released' });
  });

  it('has a gap for the address a release would make worse, beside a fixed one', () => {
    // Arrange
    const shift = slugShift({ '/blog/a': [0.173, 0.02], '/blog/b': [0.02, 0.15] });

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route.gap).toBe(true);
    expect(route.shown).toMatchObject({ url: '/blog/b', reads: 'worse-if-released' });
    expect(route.open.map(({ url }) => url)).toEqual(['/blog/b']);
  });

  it('shows the live address, not a worse removed one, and counts the removed one', () => {
    // Arrange
    const shift = slugShift({ '/blog/a': [0.173, 'absent'], '/blog/b': [0, 0] });

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route.gap).toBe(false);
    expect(route.shown).toMatchObject({ url: '/blog/b', reads: 'good' });
    expect(route.others).toEqual({ over: 0, notMeasured: 0, removed: 1 });
  });

  it('keeps the gap of an address local could not measure', () => {
    // Arrange
    const shift = slugShift({ '/blog/a': [0.173, 'timed out'], '/blog/b': [0, 0] });

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route.gap).toBe(true);
    expect(route.shown).toMatchObject({ url: '/blog/a', note: 'local-not-measured' });
  });

  it('is not confirmed, and no gap, when production stops answering for a fixed address', () => {
    // Arrange
    const shift = slugShift(
      { '/blog/a': ['timed out', 0.02], '/blog/b': [0, 0] },
      { unconfirmed: [{ route: SLUG, url: '/blog/a' }] },
    );

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route.gap).toBe(false);
    expect(route.unconfirmed).toEqual(['/blog/a']);
  });

  it('shows a removed address when no live one is left', () => {
    // Arrange: the second is gone too, and production did not answer for it.
    const shift = slugShift({
      '/blog/a': [0.173, 'absent'],
      '/blog/b': ['timed out', 'absent'],
    });

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route.gap).toBe(false);
    expect(route.shown).toMatchObject({ url: '/blog/a', reads: 'removed-not-released' });
    expect(route.others).toEqual({ over: 0, notMeasured: 1, removed: 0 });
  });

  it('shows a live address with no figure before a removed one with a figure', () => {
    // Arrange
    const shift = slugShift({
      '/blog/a': [0.173, 'absent'],
      '/blog/b': ['timed out', 'timed out'],
    });

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route.shown).toMatchObject({ url: '/blog/b', reads: 'not-measured' });
    expect(route.others.removed).toBe(1);
  });

  it('has one gap for two open addresses, shown by the worse, the other counted', () => {
    // Arrange
    const shift = slugShift({
      '/blog/a': [0.12, 0.12],
      '/blog/b': [0, [0.1, 0.3]],
      '/blog/c': [0, 0],
      '/blog/d': ['timed out', 'timed out'],
    });

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route.open.map(({ url }) => url)).toEqual(['/blog/b', '/blog/a']);
    expect(route.shown?.url).toBe('/blog/b');
    expect(route.others).toEqual({ over: 1, notMeasured: 1, removed: 0 });
  });

  it('carries the note of an open gap, which stays open', () => {
    // Arrange
    const shift = slugShift(
      { '/blog/a': [0.173, 0.173] },
      { worked: { [SLUG]: 'PR #1250' } },
    );

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route).toMatchObject({ gap: true, worked: 'PR #1250' });
  });

  it('drops the note once the gap is closed', () => {
    // Arrange
    const shift = slugShift(
      { '/blog/a': [0.173, 0.02] },
      { worked: { [SLUG]: 'PR #1250' } },
    );

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route).not.toHaveProperty('worked');
  });
});

describe('shiftVerdict, across the two sides', () => {
  it('measures a route one side knows no address of by the other, with the reason', () => {
    // Arrange
    const shift = shiftOf(
      side({ [SLUG]: 'No known URL' }),
      side({ [SLUG]: { '/blog/a': 0.15 } }),
    );

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route.gap).toBe(true);
    expect(route.shown).toMatchObject({
      note: 'production-not-measured',
      reasons: [{ side: 'production', reason: 'No known URL' }],
    });
    expect(route.notAsked).toEqual([{ side: 'production', reason: 'No known URL' }]);
  });

  it('keeps a route neither side knows an address of, with nothing to show', () => {
    // Arrange
    const shift = shiftOf(side({ [SLUG]: 'No known URL' }), undefined);

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route.gap).toBe(false);
    expect(route.shown).toBeUndefined();
    expect(route.notAsked).toHaveLength(1);
  });

  it('never takes a missing row for an absent address', () => {
    // Arrange: only local lists b.
    const shift = shiftOf(
      side({ [SLUG]: { '/blog/a': 0 } }),
      side({ [SLUG]: { '/blog/a': 0, '/blog/b': 0.02 } }),
    );

    // Act
    const { shown } = onlyRoute(shift);

    // Assert
    expect(shown).toMatchObject({
      url: '/blog/b',
      reads: 'good',
      note: 'production-not-measured',
    });
  });

  it('decides by local, with the reason, when production failed as a whole', () => {
    // Arrange
    const shift = shiftOf(failed('the control failed'), side({ '/': { '/': 0.15 } }));

    // Act
    const { shown, gap } = onlyRoute(shift);

    // Assert
    expect(gap).toBe(true);
    expect(shown?.reasons).toEqual([
      { side: 'production', reason: 'the control failed' },
    ]);
  });

  it('lists the routes not confirmed when both sides failed as a whole', () => {
    // Arrange
    const shift = shiftOf(failed('no browser'), failed('no browser'), 'some', {
      unconfirmed: [{ route: SLUG, url: '/blog/a' }],
    });

    // Act
    const route = onlyRoute(shift);

    // Assert
    expect(route).toMatchObject({ route: SLUG, gap: false, unconfirmed: ['/blog/a'] });
    expect(route.shown).toMatchObject({ reads: 'not-measured' });
  });

  it('keeps an address no route answers apart, with its figures or its reason, never a gap', () => {
    // Arrange
    const shift = shiftOf(
      side({ '/': { '/': 0 } }, { '/old': 'answered 500', '/x': 0.3 }),
      undefined,
    );

    // Act
    const { routes, unmatched } = shiftVerdict(shift);

    // Assert
    expect(routes.map(({ route }) => route)).toEqual(['/']);
    expect(unmatched).toMatchObject([
      {
        url: '/old',
        gap: false,
        reasons: [{ side: 'production', reason: 'answered 500' }],
      },
      { url: '/x', gap: false, shown: { read: { mobile: 0.3 } } },
    ]);
  });

  it('files an address under the route that answers it on either side', () => {
    // Arrange: `next start` states no matched route, so local did not place it.
    const shift = shiftOf(side({ '/[locale]': { '/': 0.15 } }), side({}, { '/': 0.02 }));

    // Act
    const { routes, unmatched } = shiftVerdict(shift);

    // Assert
    expect(unmatched).toEqual([]);
    expect(routes).toMatchObject([
      { route: '/[locale]', gap: false, shown: { reads: 'fixed-not-released' } },
    ]);
  });
});
