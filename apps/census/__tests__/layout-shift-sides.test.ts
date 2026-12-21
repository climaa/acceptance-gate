import { describe, expect, it } from 'vitest';

import {
  rewritesIn,
  withKnownRoutes,
  withLocalOnly,
  withoutGone,
} from '@/lib/collect/layout-shift.ts';
import { finishedNotes, unconfirmedIn } from '@/lib/layout-shift.ts';

import { failed, shiftOf, side, SLUG, slugShift } from './shift-samples.ts';

const NOT_ASKED = 'No known URL: neither the sitemap nor the config names one';
const ONLY_LOCAL = 'not asked for: only the other side lists it';

/** What the two sides are made to agree on before they are recorded. */
describe('withLocalOnly', () => {
  const local = side({ '/': { '/': 0 }, [SLUG]: { '/blog/a': 0, '/blog/new': 0.2 } });

  it('states an address absent when production’s sitemap lists others of its route', () => {
    // Arrange
    const production = side({ '/': { '/': 0 }, [SLUG]: { '/blog/a': 0 } });

    // Act
    const agreed = withLocalOnly(production, local, { routes: ['/', SLUG] });

    // Assert
    expect(agreed).toEqual(
      side({ '/': { '/': 0 }, [SLUG]: { '/blog/a': 0, '/blog/new': 'absent' } }),
    );
  });

  it('states it absent when the published code has no such route', () => {
    // Arrange
    const production = side({ '/': { '/': 0 } });

    // Act
    const agreed = withLocalOnly(production, side({ [SLUG]: { '/blog/a': 0 } }), {
      routes: ['/'],
    });

    // Assert
    expect(agreed).toEqual(side({ '/': { '/': 0 }, [SLUG]: { '/blog/a': 'absent' } }));
  });

  it('leaves it unmeasured when the published code is not known', () => {
    // Arrange
    const production = side({ '/': { '/': 0 }, [SLUG]: { '/blog/a': 0 } });

    // Act
    const agreed = withLocalOnly(production, local, {});

    // Assert
    expect(agreed).toEqual(
      side({ '/': { '/': 0 }, [SLUG]: { '/blog/a': 0, '/blog/new': ONLY_LOCAL } }),
    );
  });

  it('leaves it unmeasured when only the config, not a sitemap, names the route’s others', () => {
    // Arrange
    const production = side({ '/': { '/': 0 }, [SLUG]: { '/blog/a': 0 } });

    // Act
    const agreed = withLocalOnly(production, local, {
      routes: ['/', SLUG],
      paths: ['/blog/a'],
    });

    // Assert
    expect(agreed).toEqual(
      side({ '/': { '/': 0 }, [SLUG]: { '/blog/a': 0, '/blog/new': ONLY_LOCAL } }),
    );
  });

  it('gives an address to a route production knew none of, and one with no route apart', () => {
    // Arrange
    const production = side({ [SLUG]: NOT_ASKED });

    // Act
    const agreed = withLocalOnly(
      production,
      side({ [SLUG]: { '/blog/a': 0 } }, { '/odd': 0 }),
      { routes: [SLUG] },
    );

    // Assert
    expect(agreed).toEqual(
      side({ [SLUG]: { '/blog/a': ONLY_LOCAL } }, { '/odd': ONLY_LOCAL }),
    );
  });

  it.each([
    ['production failed', failed('timed out'), local],
    ['local failed', side({ '/': { '/': 0 } }), failed('timed out')],
    ['local did not run', side({ '/': { '/': 0 } }), undefined],
  ])('changes nothing when %s', (_what, production, other) => {
    // Act
    const agreed = withLocalOnly(production, other, { routes: ['/'] });

    // Assert
    expect(agreed).toBe(production);
  });
});

describe('withoutGone', () => {
  it('drops an address absent from both sides, and leaves its route with none', () => {
    // Arrange
    const both = side({ '/': { '/': 0 }, [SLUG]: { '/blog/old': 'absent' } });

    // Act
    const { sides, gone } = withoutGone({ production: both, local: both });

    // Assert
    const left = side({ '/': { '/': 0 }, [SLUG]: NOT_ASKED });
    expect(gone).toEqual(['/blog/old']);
    expect(sides).toEqual({ production: left, local: left });
  });

  it('takes absent from production alone for gone when local did not run: it is the same code', () => {
    // Arrange
    const production = side({ [SLUG]: { '/blog/a': 0, '/blog/old': 'absent' } });

    // Act
    const { sides } = withoutGone({ production, local: undefined });

    // Assert
    expect(sides).toEqual({
      production: side({ [SLUG]: { '/blog/a': 0 } }),
      local: undefined,
    });
  });

  it('keeps an address one side has, or may have', () => {
    // Arrange
    const local = side({ [SLUG]: { '/blog/a': 'absent' } });

    // Act
    const measured = withoutGone({
      production: side({ [SLUG]: { '/blog/a': 0 } }),
      local,
    });
    const unknown = withoutGone({ production: failed('timed out'), local });

    // Assert
    expect(measured.gone).toEqual([]);
    expect(unknown.gone).toEqual([]);
  });
});

describe('withKnownRoutes', () => {
  const previous = [undefined, failed('x'), side({ '/[locale]': { '/': 0.2 } })];

  it('files an unmatched address under the route it had, while the app has it', () => {
    // Act
    const filed = withKnownRoutes(side({}, { '/': 0.2, '/odd': 0 }), previous, [
      '/[locale]',
    ]);

    // Assert
    expect(filed).toEqual(side({ '/[locale]': { '/': 0.2 } }, { '/odd': 0 }));
  });

  it('leaves it apart when the app no longer has that route', () => {
    // Act
    const filed = withKnownRoutes(side({}, { '/': 0.2 }), previous, ['/about']);

    // Assert
    expect(filed).toEqual(side({}, { '/': 0.2 }));
  });
});

/** What the local server is told, since it never says which route it matched. */
describe('rewritesIn', () => {
  const routes = ['/[lang]', '/[lang]/models'];
  const rewritten = side({ '/[lang]/models': { '/models': 0.2, '/es/models': 0 } });

  it('names the route of an address that does not fit it, and no other', () => {
    // Act
    const rewrites = rewritesIn([undefined, failed('x'), rewritten], routes);

    // Assert
    expect(rewrites).toEqual({ '/models': '/[lang]/models' });
  });

  it('keeps the route an address had when the last side did not read it', () => {
    // Arrange
    const missed = side({ '/[lang]': { '/models': 'timed out' } });

    // Act & Assert
    expect(rewritesIn([rewritten, missed], routes)).toEqual({
      '/models': '/[lang]/models',
    });
  });

  it('drops it once a later side reads the address under its own route', () => {
    // Arrange
    const direct = side({ '/[lang]': { '/models': 0 } });

    // Act & Assert
    expect(rewritesIn([rewritten, direct], routes)).toEqual({});
  });

  it('drops a route the checkout no longer has', () => {
    // Act & Assert
    expect(rewritesIn([rewritten], ['/[lang]'])).toEqual({});
  });
});

/** An address that stops being measured must not read as a gap that was closed. */
describe('unconfirmedIn', () => {
  const A = { route: SLUG, url: '/blog/a' };
  const was = shiftOf(side({ [SLUG]: { '/blog/a': 0.173, '/blog/b': 0 } }), undefined);

  it('keeps an open address production now misses, though local reads good', () => {
    // Arrange
    const now = slugShift({ '/blog/a': ['timed out', 0.02], '/blog/b': [0, 0] });

    // Act & Assert
    expect(unconfirmedIn(was, now)).toEqual([A]);
  });

  it('keeps one that was already waiting', () => {
    // Arrange
    const waiting = slugShift({ '/blog/a': ['timed out', 0] }, { unconfirmed: [A] });

    // Act & Assert
    expect(unconfirmedIn(waiting, waiting)).toEqual([A]);
  });

  it.each([
    ['measured', slugShift({ '/blog/a': [0.01, 0.01] })],
    ['stated absent', slugShift({ '/blog/a': ['absent', 0.01] })],
    ['listed by nothing', slugShift({ '/blog/b': [0, 0] })],
    ['open again, by local', slugShift({ '/blog/a': ['timed out', 0.2] })],
  ])('lets it go once it is %s', (_what, now) => {
    // Act & Assert
    expect(unconfirmedIn(was, now)).toEqual([]);
  });

  it('settles nothing when the side failed as a whole', () => {
    // Arrange
    const now = shiftOf(failed('the control failed'), undefined);

    // Act & Assert
    expect(unconfirmedIn(was, now)).toEqual([A]);
  });

  it('confirms by local where there is no production', () => {
    // Arrange
    const before = shiftOf(undefined, side({ [SLUG]: { '/blog/a': 0.2 } }));
    const now = shiftOf(undefined, side({ [SLUG]: { '/blog/a': 'timed out' } }));

    // Act & Assert
    expect(unconfirmedIn(before, now)).toEqual([A]);
  });

  it('has none in a first measurement', () => {
    // Act & Assert
    expect(unconfirmedIn(undefined, was)).toEqual([]);
  });
});

describe('finishedNotes', () => {
  const worked = { [SLUG]: 'PR #1250' };

  it('names a route that reads good in production', () => {
    // Arrange
    const shift = shiftOf(side({ [SLUG]: { '/blog/a': 0.05 } }), undefined, 'none', {
      worked,
    });

    // Act & Assert
    expect(finishedNotes(shift)).toEqual([SLUG]);
  });

  it.each([
    ['an address is still over', side({ [SLUG]: { '/blog/a': 0, '/blog/b': 0.2 } })],
    ['an address was not measured', side({ [SLUG]: { '/blog/a': 0, '/blog/b': 'x' } })],
    ['no address is known', side({ [SLUG]: NOT_ASKED })],
    ['production failed', failed('timed out')],
  ])('keeps the note while %s', (_what, production) => {
    // Arrange
    const shift = shiftOf(production, undefined, 'none', { worked });

    // Act & Assert
    expect(finishedNotes(shift)).toEqual([]);
  });

  it('keeps the note while a release would open the gap again', () => {
    // Arrange
    const shift = slugShift({ '/blog/a': [0, 0.2] }, { worked });

    // Act & Assert
    expect(finishedNotes(shift)).toEqual([]);
  });
});
