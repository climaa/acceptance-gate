import { describe, expect, it } from 'vitest';

import { withLayoutShift } from '@/app/_screens/layout-shift.ts';
import { gapRows } from '@/lib/filter.ts';
import { mayShiftPrompt } from '@/lib/gap-prompt.ts';
import {
  layoutShiftView,
  type LayoutShiftView,
  type ShiftRow,
} from '@/lib/layout-shift-view.ts';
import type { LayoutShift, MayShiftRow, Measurement } from '@/lib/measurement.ts';
import { validateMeasurement } from '@/lib/validate.ts';
import { workspaceView } from '@/lib/workspace.ts';
import { sample } from './sample';
import { failed, type Said, shiftOf, side, SLUG, slugShift } from './shift-samples';

const { measurement } = sample();

/** The sample's blog with this layout shift and these lines, and nothing else changed. */
function viewOf(
  layoutShift: LayoutShift | undefined,
  mayShift?: MayShiftRow[],
  path = 'apps/blog',
): LayoutShiftView | null {
  const ws = measurement.workspaces.find((w) => w.path === path)!;
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured') throw new Error(`the sample measures ${path}`);
  return layoutShiftView(measurement, {
    ...ws,
    dimensions: {
      ...ws.dimensions,
      visual: {
        ...visual,
        ...(layoutShift && { layoutShift }),
        ...(mayShift && { mayShift }),
      },
    },
  });
}

function measured(shift: LayoutShift) {
  const readings = viewOf(shift)?.readings;
  if (readings?.state !== 'measured') throw new Error('expected a measured card');
  return readings;
}

/** The only route's row, wherever the card puts it. */
function rowOf(shift: LayoutShift): ShiftRow {
  const { rows, notMeasured } = measured(shift);
  const all = [...rows, ...(notMeasured?.rows ?? [])];
  expect(all).toHaveLength(1);
  return all[0]!;
}

/** One address read as `[production, local]`. */
const one = (
  production: Said | undefined,
  local: Said | undefined,
  unreleased?: 'none' | 'some' | 'unknown',
  rest?: Partial<LayoutShift>,
) =>
  shiftOf(
    production === undefined ? undefined : side({ '/a': { '/a': production } }),
    local === undefined ? undefined : side({ '/a': { '/a': local } }),
    unreleased,
    rest,
  );

const labels = (row: ShiftRow) => row.badges.map(({ label }) => label);
const LOST = 'timed out';

describe('a row, by what its address reads as (PLAN §3)', () => {
  it.each<
    [
      production: Said | undefined,
      local: Said | undefined,
      unreleased: 'none' | 'some' | 'unknown',
      state: string,
      badges: string[],
    ]
  >([
    [0.02, undefined, 'none', 'Production value', ['good']],
    [0.02, 0.03, 'some', 'Local value · production 0.020', ['good']],
    [
      0,
      0.15,
      'some',
      'Worse if released · local value; production 0.000',
      ['needs work'],
    ],
    [0, 0.15, 'unknown', 'Local differs · local value; production 0.000', ['needs work']],
    [0.3, undefined, 'none', 'Over the line · production value', ['poor']],
    [0.447, 0.462, 'some', 'Over the line · local value; production 0.447', ['poor']],
    [
      0.124,
      0.02,
      'some',
      'Fixed, not released · local value; production 0.124',
      ['good'],
    ],
    [
      0.173,
      0.02,
      'unknown',
      'Local differs · production value; local 0.020',
      ['needs work'],
    ],
    [0.02, LOST, 'some', 'Production value · local not measured, timed out', ['good']],
    [
      0.15,
      LOST,
      'some',
      'Production value · local not measured, timed out',
      ['needs work'],
    ],
    [
      0.172,
      'absent',
      'some',
      'Removed, not released · production value; this code has no such route',
      ['removed'],
    ],
    [0.112, 'absent', 'unknown', 'Production value · not in this code', ['needs work']],
    [
      LOST,
      0.143,
      'some',
      'Local value · production not measured, timed out',
      ['needs work'],
    ],
    [LOST, 'answered 500', 'some', 'Production timed out; local answered 500', []],
    [LOST, undefined, 'none', 'Production timed out', []],
    [LOST, 'absent', 'unknown', 'Production timed out; not in this code', []],
    [
      'absent',
      0.118,
      'some',
      'New, not released · local value; production has no such route',
      ['needs work'],
    ],
    ['absent', 'answered 404', 'some', 'New, not released · local answered 404', []],
    [undefined, 0.02, 'some', 'Local value', ['good']],
    [undefined, 0.462, 'some', 'Over the line · local value', ['poor']],
    [undefined, LOST, 'some', 'Local timed out', []],
  ])(
    'production %s, local %s, %s: %s',
    (production, local, unreleased, state, badges) => {
      // Arrange
      const shift = one(production, local, unreleased);

      // Act
      const row = rowOf(shift);

      // Assert
      expect(row.state).toBe(state);
      expect(labels(row)).toEqual(badges);
    },
  );
});

describe('a route with several addresses', () => {
  it.each<
    [what: string, urls: Record<string, readonly [Said, Said]>, row: Partial<ShiftRow>]
  >([
    [
      'fixed here',
      { '/blog/a': [0.173, 0.02], '/blog/b': [0, 0] },
      { url: '/blog/a', state: 'Fixed, not released · local value; production 0.173' },
    ],
    [
      'one worse here',
      { '/blog/a': [0.173, 0.02], '/blog/b': [0.02, 0.15] },
      { url: '/blog/b', state: 'Worse if released · local value; production 0.020' },
    ],
    [
      'one deleted here, beside a live one',
      { '/blog/a': [0.173, 'absent'], '/blog/b': [0, 0] },
      {
        url: '/blog/b',
        state: 'Local value · production 0.000',
        more: '1 URL removed, not released',
      },
    ],
    [
      'one not measured here',
      { '/blog/a': [0.173, LOST], '/blog/b': [0, 0] },
      { url: '/blog/a', state: 'Production value · local not measured, timed out' },
    ],
    [
      'one new, of a route production has',
      { '/blog/a': ['absent', 0.15], '/blog/b': [0, 0] },
      {
        url: '/blog/a',
        state: 'New, not released · local value; production has no such URL',
      },
    ],
    [
      'two more over, and one not measured',
      {
        '/blog/a': [0.3, 0.3],
        '/blog/b': [0.2, 0.2],
        '/blog/c': [0.15, 0.15],
        '/blog/d': [LOST, LOST],
      },
      { url: '/blog/a', more: '2 more URLs over 0.1 · 1 URL not measured' },
    ],
    [
      'none measured',
      { '/blog/a': [LOST, LOST], '/blog/b': [LOST, LOST], '/blog/c': [LOST, LOST] },
      { url: '/blog/a', more: '2 more URLs not measured' },
    ],
  ])('%s', (_what, urls, expected) => {
    // Arrange
    const shift = slugShift(urls);

    // Act
    const row = rowOf(shift);

    // Assert
    expect(row).toMatchObject(expected);
  });

  it('says one that waits is not confirmed, beside a live one', () => {
    // Arrange
    const shift = slugShift(
      { '/blog/a': [LOST, 0.02], '/blog/b': [0.05, 0.05] },
      { unconfirmed: [{ route: SLUG, url: '/blog/a' }] },
    );

    // Act
    const row = rowOf(shift);

    // Assert
    expect(row.url).toBe('/blog/b');
    expect(row.more).toBe('1 more URL not confirmed');
    expect(labels(row)).toEqual(['not confirmed', 'good']);
  });

  it('says why nothing lists an address: once when the sides agree, else by side', () => {
    // Arrange
    const same = shiftOf(
      side({ [SLUG]: 'No known URL' }),
      side({ [SLUG]: 'No known URL' }),
    );
    const apart = shiftOf(side({ [SLUG]: 'No known URL' }), side({ [SLUG]: 'skipped' }));

    // Act
    const states = [same, apart].map((shift) => rowOf(shift).state);

    // Assert
    expect(states).toEqual(['No known URL', 'Production: No known URL; local: skipped']);
  });
});

describe('a row’s figures', () => {
  it('leads with the worse viewport, and says when the other is over too', () => {
    // Arrange
    const shift = one([0.12, 0.3], undefined, 'none');

    // Act
    const { figures } = rowOf(shift);

    // Assert
    expect(figures).toEqual({
      value: 0.3,
      band: 'poor',
      text: '0.300',
      viewport: 'desktop',
      other: 'mobile 0.120',
      otherOver: true,
    });
  });

  it.each<[what: string, said: Said, figures: object]>([
    ['the phone on a tie', [0.05, 0.05], { viewport: 'mobile', other: 'desktop 0.050' }],
    ['0 on both', [0, 0], { value: 0, text: '0.000', band: 'good', otherOver: false }],
    ['0.4, the end of the axis', [0.4, 0], { value: 0.4, band: 'poor' }],
    ['a value past the axis whole', [1.25, 0], { value: 1.25, text: '1.250' }],
  ])('gives %s', (_what, said, expected) => {
    // Arrange
    const shift = one(said, undefined, 'none');

    // Act
    const { figures } = rowOf(shift);

    // Assert
    expect(figures).toMatchObject(expected);
  });

  it('never calls a removed route’s second figure over the line', () => {
    // Arrange
    const shift = one([0.3, 0.2], 'absent', 'some');

    // Act
    const { figures } = rowOf(shift);

    // Assert
    expect(figures).toMatchObject({ band: 'removed', otherOver: false });
  });
});

/** `n` routes at `value`, named so their order by name is their order here. */
const routes = (n: number, value: Said, name = 'r') =>
  Object.fromEntries(
    Array.from({ length: n }, (_, i) => {
      const route = `/${name}${String(i).padStart(2, '0')}`;
      return [route, { [route]: value }];
    }),
  );

describe('what moved', () => {
  const moving = (value: number) =>
    shiftOf(
      {
        state: 'measured',
        unmatched: [],
        routes: [
          {
            state: 'asked',
            route: '/a',
            urls: [
              {
                state: 'measured',
                url: '/a',
                mobile: value,
                desktop: 0,
                moved: 'main>p',
              },
            ],
          },
        ],
      },
      undefined,
    );

  it.each([
    [0.2, { short: 'main>p', full: 'main>p' }],
    [0.05, undefined],
  ])('at %s is %o: the row of a gap alone names it', (value, moved) => {
    // Arrange
    const shift = moving(value);

    // Act & Assert
    expect(rowOf(shift).moved).toEqual(moved);
  });
});

describe('the order and the fold', () => {
  it('puts gaps first, then what is not confirmed, then the rest; by figure, then by name', () => {
    // Arrange
    const shift = shiftOf(
      side({
        '/tie-b': { '/tie-b': 0.05 },
        '/tie-a': { '/tie-a': 0.05 },
        '/waits': { '/waits': LOST },
        '/low': { '/low': 0.11 },
        '/high': { '/high': 0.3 },
        '/best': { '/best': 0.09 },
      }),
      side({
        '/tie-b': { '/tie-b': 0.05 },
        '/tie-a': { '/tie-a': 0.05 },
        '/waits': { '/waits': 0 },
        '/low': { '/low': 0.11 },
        '/high': { '/high': 0.3 },
        '/best': { '/best': 0.09 },
      }),
      'some',
      { unconfirmed: [{ route: '/waits', url: '/waits' }] },
    );

    // Act
    const { rows } = measured(shift);

    // Assert
    expect(rows.map(({ route }) => route)).toEqual([
      '/high',
      '/low',
      '/waits',
      '/best',
      '/tie-a',
      '/tie-b',
    ]);
  });

  it.each([
    [0, 0, null],
    [1, 1, null],
    [10, 10, null],
    [11, 10, { show: 'Show 1 more route', hide: 'Hide 1 route' }],
    [12, 10, { show: 'Show 2 more routes', hide: 'Hide 2 routes' }],
  ])('of %i routes shows %i', (n, shown, fold) => {
    // Arrange
    const shift = shiftOf(side(routes(n, 0.01)), undefined);

    // Act
    const { rows, folded } = measured(shift);

    // Assert
    expect(rows).toHaveLength(shown);
    expect(folded && { show: folded.show, hide: folded.hide }).toEqual(fold);
  });

  it('folds neither a gap nor a low route not confirmed, however many', () => {
    // Arrange
    const said = (waits: Said) =>
      side({
        ...routes(12, 0.2, 'gap'),
        ...routes(3, 0.09, 'good'),
        '/waits': { '/waits': waits },
      });
    const shift = shiftOf(said(LOST), said(0.001), 'some', {
      unconfirmed: [{ route: '/waits', url: '/waits' }],
    });

    // Act
    const { rows, folded } = measured(shift);

    // Assert
    expect(rows).toHaveLength(13);
    expect(rows.at(-1)?.route).toBe('/waits');
    expect(folded?.rows.map(({ route }) => route)).toEqual([
      '/good00',
      '/good01',
      '/good02',
    ]);
  });

  it('keeps the routes with no figure in a group of their own, out of the fold', () => {
    // Arrange
    const shift = shiftOf(
      side({ ...routes(10, 0.01), '/lost': { '/lost': LOST } }),
      undefined,
    );

    // Act
    const { rows, folded, notMeasured } = measured(shift);

    // Assert
    expect(rows).toHaveLength(10);
    expect(folded).toBeNull();
    expect(notMeasured).toMatchObject({
      heading: '1 route not measured',
      rows: [{ route: '/lost', state: 'Production timed out' }],
    });
  });
});

describe('the counts', () => {
  const counts = (shift: LayoutShift) =>
    measured(shift).counts.map(({ label, tone }) => [label, tone]);

  it('is a green 0 only when every route is measured and confirmed', () => {
    // Arrange & Act & Assert
    expect(counts(one(0.02, undefined, 'none'))).toEqual([['0 gaps', 'success']]);
  });

  it('is a neutral 0 beside a route not measured', () => {
    // Arrange & Act & Assert
    expect(counts(one(LOST, undefined, 'none'))).toEqual([
      ['0 gaps', 'neutral'],
      ['1 not measured', 'neutral'],
    ]);
  });

  it('is a neutral 0 beside a route not confirmed', () => {
    // Arrange
    const shift = one(LOST, 0.02, 'some', { unconfirmed: [{ route: '/a', url: '/a' }] });

    // Act & Assert
    expect(counts(shift)).toEqual([
      ['0 gaps', 'neutral'],
      ['1 not confirmed', 'warning'],
    ]);
  });

  it('is a neutral 0 when no route is known', () => {
    // Arrange & Act & Assert
    expect(counts(shiftOf(side({}), undefined))).toEqual([['0 gaps', 'neutral']]);
  });

  it('counts routes, and a route that is both not confirmed and not measured in each', () => {
    // Arrange
    const shift = shiftOf(
      side({ [SLUG]: { '/blog/a': 0.2, '/blog/b': 0.3 }, '/lost': { '/lost': LOST } }),
      undefined,
      'none',
      { unconfirmed: [{ route: '/lost', url: '/lost' }] },
    );

    // Act & Assert
    expect(counts(shift)).toEqual([
      ['1 gap', 'danger'],
      ['1 not confirmed', 'warning'],
      ['1 not measured', 'neutral'],
    ]);
  });
});

describe('the source line', () => {
  const good = side({ '/a': { '/a': 0.01 } });
  const COMMIT = '0514dc9';
  const source = (
    change: Partial<NonNullable<LayoutShift['production']>>,
    shift: LayoutShift,
  ) =>
    measured({
      ...shift,
      ...(shift.production && { production: { ...shift.production, ...change } }),
    }).source;

  it.each<[string, string]>([
    [
      source({ version: '1.19.0' }, shiftOf(good, good)),
      `production v1.19.0 · local build ${COMMIT}, with code not released`,
    ],
    [
      source({ version: '1.19.0' }, shiftOf(good, undefined)),
      'production v1.19.0 · nothing unreleased, so no local build',
    ],
    [
      source({ version: '1.19.0' }, shiftOf(good, good, 'unknown')),
      `production v1.19.0 · local build ${COMMIT} · cannot tell what is unreleased: no version tag`,
    ],
    [
      source({}, shiftOf(undefined, good)),
      `local build ${COMMIT} · this app has no production URL`,
    ],
    [
      source({ version: '1.19.0' }, shiftOf(good, failed('the build failed'))),
      'production v1.19.0 · local not measured: the build failed',
    ],
    [
      source({ version: '1.19.0' }, shiftOf(failed('answered 503'), good)),
      `production not measured: answered 503 · local build ${COMMIT}, with code not released`,
    ],
    [
      source({ commit: '430cf83aaaa' }, shiftOf(good, undefined)),
      'production 430cf83, which states no version · nothing unreleased, so no local build',
    ],
    [
      source({}, shiftOf(good, undefined)),
      'production, which states no version · nothing unreleased, so no local build',
    ],
  ])('%s', (said, expected) => {
    // Assert
    expect(said).toBe(expected);
  });

  it('leaves a side that failed as a whole to that line: its rows do not repeat it', () => {
    // Arrange
    const shift = shiftOf(
      side({ '/a': { '/a': 0.074 }, '/b': { '/b': 0.2 }, '/c': { '/c': LOST } }),
      failed('its serve entry says it is not built here'),
      'some',
      { unconfirmed: [{ route: '/c', url: '/c' }] },
    );

    // Act
    const { rows, notMeasured } = measured(shift);

    // Assert
    expect(rows.map(({ state }) => state)).toEqual([
      'Over the line · production value',
      'Production value',
    ]);
    expect(notMeasured?.rows[0]).toMatchObject({
      state: 'Production timed out; over 0.1 last time',
      badges: [{ label: 'not confirmed' }],
    });
  });
});

describe('a card not measured as a whole', () => {
  const REASON = 'The control failed: control.html (mobile) read 0, not 0.168.';

  it.each([
    ['both sides, for one reason', shiftOf(failed(REASON), failed(REASON)), REASON],
    [
      'both sides, each for its own',
      shiftOf(failed('answered 503'), failed('the build failed')),
      'Production: answered 503; local: the build failed',
    ],
    ['the only side', shiftOf(undefined, failed('the build failed')), 'The build failed'],
  ])('gives the reason alone when nothing waits: %s', (_what, shift, reason) => {
    // Act
    const readings = viewOf(shift)?.readings;

    // Assert
    expect(readings).toEqual({
      state: 'unmeasured',
      title: 'Not measured',
      reason,
      notConfirmed: null,
    });
  });

  it('lists the routes that wait, with no figure', () => {
    // Arrange
    const shift = shiftOf(failed(REASON), failed(REASON), 'some', {
      unconfirmed: [
        { route: SLUG, url: '/blog/a' },
        { route: SLUG, url: '/blog/b' },
        { route: '/about', url: '/about' },
      ],
    });

    // Act
    const readings = viewOf(shift)?.readings;

    // Assert
    const state = 'Over 0.1 last time, and not measured since';
    const badges = [{ label: 'not confirmed', tone: 'warning' }];
    expect(readings).toMatchObject({
      notConfirmed: {
        heading: '2 routes not confirmed',
        rows: [
          { route: '/about', state, badges },
          {
            route: SLUG,
            url: '/blog/a',
            state,
            badges,
            more: '1 more URL not confirmed',
          },
        ],
      },
    });
  });
});

describe('the addresses no route answers', () => {
  const unmatched = (urls: Record<string, Said>) =>
    measured(shiftOf(side({ '/a': { '/a': 0 } }, urls), undefined)).unmatched;

  it('are not mentioned when there are none', () => {
    // Arrange & Act & Assert
    expect(unmatched({})).toBeNull();
  });

  it('take one sentence when there is one', () => {
    // Arrange & Act & Assert
    expect(unmatched({ '/old': [0.064, 0.012] })).toEqual({
      text: '1 URL matches no known route: /old, mobile 0.064, desktop 0.012',
      lines: [],
    });
  });

  it('take a line each when there are more, with its reason when it has no figure', () => {
    // Arrange & Act & Assert
    expect(unmatched({ '/old': 0.3, '/older': LOST })).toEqual({
      text: '2 URLs match no known route:',
      lines: [
        '/old, mobile 0.300, desktop 0.000',
        '/older, not measured: production timed out',
      ],
    });
  });
});

const row = (
  n: number,
  cause: MayShiftRow['cause'] = 'image-without-size',
): MayShiftRow => ({
  file: `app/page-${n}.tsx`,
  line: n,
  cause,
});

describe('the code that may shift', () => {
  it('draws no card for a workspace with neither a reading nor a line', () => {
    // Arrange & Act & Assert
    expect(viewOf(undefined)).toBeNull();
    expect(viewOf(undefined, [])).toBeNull();
  });

  it('draws no panel beside the readings when no line may shift', () => {
    // Arrange & Act
    const view = viewOf(one(0, undefined, 'none'), []);

    // Assert
    expect(view?.readings).not.toBeNull();
    expect(view?.mayShift).toBeNull();
  });

  it.each([
    ['apps/blog', /^This app is not set up to be served/],
    ['packages/ui', /^A package serves no route of its own/],
  ])('stands alone in %s, with no reading and no route', (path, caption) => {
    // Arrange & Act
    const view = viewOf(undefined, [row(1)], path);

    // Assert
    expect(view).toMatchObject({ title: 'Layout shift', readings: null });
    expect(view?.caption).toMatch(caption);
    expect(view?.mayShift?.heading).toBe('1 place in the code may shift');
  });

  it('gives each line its place, its cause and a command of its own', () => {
    // Arrange
    const rows = [row(1), row(2, 'suspense-without-fallback')];

    // Act
    const view = viewOf(undefined, rows);

    // Assert
    expect(view?.mayShift?.rows).toEqual([
      {
        id: 'app/page-1.tsx:1 image-without-size',
        place: 'app/page-1.tsx:1',
        cause: '<img> without width and height',
        prompt: mayShiftPrompt('apps/blog', rows[0]!),
        label:
          'Copy /sc:improve prompt for app/page-1.tsx:1, <img> without width and height',
      },
      {
        id: 'app/page-2.tsx:2 suspense-without-fallback',
        place: 'app/page-2.tsx:2',
        cause: '<Suspense> without a fallback',
        prompt: mayShiftPrompt('apps/blog', rows[1]!),
        label:
          'Copy /sc:improve prompt for app/page-2.tsx:2, <Suspense> without a fallback',
      },
    ]);
  });

  it('is one place for two tags of one cause on a line, and two for two causes', () => {
    // Arrange
    const rows = [row(1), row(1), row(1, 'suspense-without-fallback')];

    // Act
    const mayShift = viewOf(undefined, rows)?.mayShift;

    // Assert
    expect(mayShift?.heading).toBe('2 places in the code may shift');
    expect(new Set(mayShift?.rows.map(({ label }) => label)).size).toBe(2);
  });

  it.each([
    [10, null],
    [11, 'Show 1 more place'],
  ])('of %i lines folds past ten', (n, show) => {
    // Arrange
    const rows = Array.from({ length: n }, (_, i) => row(i + 1));

    // Act
    const mayShift = viewOf(undefined, rows)?.mayShift;

    // Assert
    expect(mayShift?.heading).toBe(`${n} places in the code may shift`);
    expect(mayShift?.rows).toHaveLength(10);
    expect(mayShift?.folded?.show ?? null).toBe(show);
  });
});

describe('the story’s page', () => {
  const { measurement: shifted, map } = withLayoutShift(sample());
  const view = workspaceView(shifted, 'blog', map)!;
  const readings = view.layoutShift?.readings;
  if (readings?.state !== 'measured') throw new Error('expected a measured card');

  it('is a measurement the validators take', () => {
    // Arrange & Act & Assert
    expect(validateMeasurement(shifted as Measurement, map)).toEqual([]);
  });

  it('links each row with a gap to its gap, and each of those gaps back to the card', () => {
    // Arrange
    const gaps = view.gaps.groups
      .flatMap(({ rows }) => rows)
      .filter(({ kind }) => kind === 'layout-shift');

    // Act
    const hrefs = readings.rows.flatMap(({ gapHref }) => gapHref ?? []);

    // Assert
    expect(hrefs.map((href) => decodeURIComponent(href.slice(1))).sort()).toEqual(
      gaps.map(({ anchor }) => anchor).sort(),
    );
    expect(hrefs).toHaveLength(6);
    expect(gaps.map(({ seeIn }) => seeIn)).toEqual(
      gaps.map(() => ({ href: '#census-shift-title', label: 'See it in Layout shift' })),
    );
  });

  it('keeps a gap being worked on open, and says so', () => {
    // Arrange & Act
    const worked = readings.rows.find(({ route }) => route === '/[slug]');

    // Assert
    expect(worked?.worked).toBe('Worked on: PR #1250');
    expect(worked?.gapHref).toBeDefined();
  });

  it('names what moved by its last two parts, and keeps the whole selector to copy', () => {
    // Arrange & Act
    const gallery = readings.rows.find(({ route }) => route === '/gallery');

    // Assert
    expect(gallery?.moved).toEqual({
      short: '… >ul.gallery__grid>li.gallery__item',
      full: '#main>section.gallery>ul.gallery__grid>li.gallery__item',
    });
  });

  it('takes the gap’s row on every other page to the card too', () => {
    // Arrange & Act
    const hrefs = gapRows(shifted)
      .filter(({ workspace }) => workspace === '@gate/blog')
      .map(({ kind, workspaceHref }) => [kind === 'layout-shift', workspaceHref]);

    // Assert
    expect(new Set(hrefs.map(String))).toEqual(
      new Set(['false,/blog', 'true,/blog#census-shift-title']),
    );
  });

  it('offers no link back on a gap of another kind', () => {
    // Arrange & Act
    const others = view.gaps.groups
      .flatMap(({ rows }) => rows)
      .filter(({ kind }) => kind !== 'layout-shift');

    // Assert
    expect(others.every(({ seeIn }) => seeIn === undefined)).toBe(true);
  });
});
