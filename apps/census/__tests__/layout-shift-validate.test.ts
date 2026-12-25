import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import type { LayoutShift, Measurement } from '@/lib/measurement.ts';
import { validateMeasurement } from '@/lib/validate.ts';
import { failed, shiftOf, side, SLUG, slugShift } from './shift-samples';

/**
 * What the shape of a recorded layout shift allows and its rules forbid. Each
 * measurement here breaks one rule and no other, so the message is the rule's own.
 */
const FILE = path.resolve(import.meta.dirname, '..', 'fixtures', 'measurement.json');
/** The blog's place in the fixture. */
const AT = 'workspaces.1.dimensions.visual.layoutShift';

/** The fixture with a layout shift on the blog and a gap for each route named. */
function measured(layoutShift: unknown, gaps: string[] = []): Measurement {
  const measurement = JSON.parse(readFileSync(FILE, 'utf8')) as Measurement;
  const blog = measurement.workspaces[1]!;
  Object.assign(blog.dimensions.visual, { layoutShift });
  for (const route of gaps)
    measurement.gaps.push({
      id: `layout-shift:apps/blog:${route}`,
      dimension: 'visual',
      workspace: '@gate/blog',
      kind: 'layout-shift',
      subject: route,
      title: `@gate/blog: ${route} shifts`,
    });
  return measurement;
}

const STILL = side({ '/': { '/': 0 } });

describe('a recorded layout shift', () => {
  it.each<[string, LayoutShift, string[]]>([
    ['both sides, with nothing over the line', slugShift({ '/blog/a': [0, 0] }), []],
    ['a route over the line and its gap', slugShift({ '/blog/a': [0, 0.173] }), [SLUG]],
    [
      'an address not confirmed while production does not answer',
      slugShift(
        { '/blog/a': ['timed out', 0] },
        { unconfirmed: [{ route: SLUG, url: '/blog/a' }], worked: { [SLUG]: 'PR #1' } },
      ),
      [],
    ],
    ['an app with no published address', shiftOf(undefined, STILL), []],
    ['one side failed, with its reason', shiftOf(failed('no browser'), undefined), []],
  ])('is accepted: %s', (_what, shift, gaps) => {
    // Arrange
    const measurement = measured(shift, gaps);

    // Act
    const problems = validateMeasurement(measurement);

    // Assert
    expect(problems).toEqual([]);
  });

  it('is refused with four decimals: the recorded value is the one judged', () => {
    // Arrange
    const measurement = measured(shiftOf(side({ '/': { '/': 0.1004 } }), undefined));

    // Act
    const problems = validateMeasurement(measurement);

    // Assert
    expect(problems).toEqual([
      `${AT}.production.result.routes.0.urls.0.mobile: at most three decimals`,
    ]);
  });

  it.each<[string, LayoutShift, string]>([
    [
      'a local side with nothing unreleased',
      shiftOf(STILL, STILL, 'none'),
      `${AT}.local: nothing is unreleased, so local does not run`,
    ],
    [
      'no local side with unreleased code',
      shiftOf(STILL, undefined, 'some'),
      `${AT}.local: missing, and unreleased is some`,
    ],
    [
      'no local side when it is not known',
      shiftOf(STILL, undefined, 'unknown'),
      `${AT}.local: missing, and unreleased is unknown`,
    ],
    [
      'no side at all',
      shiftOf(undefined, undefined),
      `${AT}: neither production nor local, so nothing was measured`,
    ],
  ])('is refused, rule 1: %s', (_what, shift, message) => {
    // Act
    const problems = validateMeasurement(measured(shift));

    // Assert
    expect(problems).toEqual([message]);
  });

  it.each<[string, LayoutShift, string]>([
    [
      'absent in production when its commit is not known',
      shiftOf(side({ '/': { '/': 'absent' } }), STILL, 'unknown'),
      `${AT}.production.result.routes.0.urls.0: / is absent, and the published commit is not known`,
    ],
    [
      'absent on both sides',
      slugShift({ '/blog/a': ['absent', 'absent'] }),
      `${AT}.production.result.routes.0.urls.0: /blog/a is absent from both sides`,
    ],
    [
      'absent in production when both sides are one code',
      shiftOf(side({ '/': { '/': 'absent' } }), undefined, 'none'),
      `${AT}.production.result.routes.0.urls.0: / is absent from both sides`,
    ],
    [
      'absent in local with no production',
      shiftOf(undefined, side({ '/': { '/': 'absent' } })),
      `${AT}.local.routes.0.urls.0: / is absent, and there is no production`,
    ],
  ])('is refused, rule 2: %s', (_what, shift, message) => {
    // Act
    const problems = validateMeasurement(measured(shift));

    // Assert
    expect(problems).toEqual([message]);
  });

  it('is refused, rule 3: a route twice on a side', () => {
    // Arrange
    const twice = {
      state: 'measured' as const,
      routes: [
        { state: 'not-asked' as const, route: SLUG, reason: 'No known URL' },
        { state: 'not-asked' as const, route: SLUG, reason: 'No known URL' },
      ],
      unmatched: [],
    };

    // Act
    const problems = validateMeasurement(measured(shiftOf(twice, undefined)));

    // Assert
    const routes = `${AT}.production.result.routes`;
    expect(problems).toEqual([`${routes}.1.route: duplicate of ${routes}.0 (${SLUG})`]);
  });

  it.each<[string, LayoutShift, string]>([
    [
      'under two routes',
      shiftOf(undefined, side({ '/': { '/': 0 }, '/[locale]': { '/': 0 } })),
      `${AT}.local.routes.1.urls.0.url: duplicate of ${AT}.local.routes.0.urls.0 (/)`,
    ],
    [
      'under a route and under none',
      shiftOf(undefined, side({ '/': { '/': 0 } }, { '/': 0 })),
      `${AT}.local.unmatched.0.url: duplicate of ${AT}.local.routes.0.urls.0 (/)`,
    ],
  ])('is refused, rule 3: an address twice on a side, %s', (_what, shift, message) => {
    // Act
    const problems = validateMeasurement(measured(shift));

    // Assert
    expect(problems).toEqual([message]);
  });

  const unconfirmed = [{ route: SLUG, url: '/blog/a' }];

  it.each<[string, LayoutShift, string[], string]>([
    [
      'production measured it',
      slugShift({ '/blog/a': [0, 0] }, { unconfirmed }),
      [],
      `${AT}.unconfirmed.0: /blog/a is measured on the side that confirms it`,
    ],
    [
      'production states it absent',
      slugShift({ '/blog/a': ['absent', 0] }, { unconfirmed }),
      [],
      `${AT}.unconfirmed.0: /blog/a is absent on the side that confirms it`,
    ],
    [
      'the only side measured it',
      shiftOf(undefined, side({ [SLUG]: { '/blog/a': 0 } }), undefined, { unconfirmed }),
      [],
      `${AT}.unconfirmed.0: /blog/a is measured on the side that confirms it`,
    ],
    [
      'its gap is open',
      slugShift({ '/blog/a': ['timed out', 0.173] }, { unconfirmed }),
      [SLUG],
      `${AT}.unconfirmed.0: the gap of /blog/a is open`,
    ],
  ])(
    'is refused, rule 4: an address not confirmed when %s',
    (_what, shift, gaps, message) => {
      // Act
      const problems = validateMeasurement(measured(shift, gaps));

      // Assert
      expect(problems).toEqual([message]);
    },
  );

  it('is refused, rule 5: a route over the line with no gap', () => {
    // Act
    const problems = validateMeasurement(measured(slugShift({ '/blog/a': [0, 0.173] })));

    // Assert
    expect(problems).toEqual([
      `${AT}: ${SLUG} is over the line and has no layout-shift gap`,
    ]);
  });

  it.each<[string, LayoutShift | undefined]>([
    ['nothing over the line', slugShift({ '/blog/a': [0.173, 0] })],
    ['no layout shift recorded', undefined],
  ])('is refused, rule 5: a gap with %s', (_what, shift) => {
    // Act
    const problems = validateMeasurement(measured(shift, [SLUG]));

    // Assert
    expect(problems).toEqual([
      `gaps.3: no address of ${SLUG} is over the line in @gate/blog`,
    ]);
  });
});

describe('the files that may shift', () => {
  const withRows = (mayShift: unknown) => {
    const measurement = measured(undefined);
    Object.assign(measurement.workspaces[1]!.dimensions.visual, { mayShift });
    return measurement;
  };

  it('are accepted, and so is having looked and found none', () => {
    // Arrange
    const row = { file: 'app/page.tsx', line: 39, cause: 'image-without-size' };

    // Act
    const problems = [[], [row]].flatMap((rows) => validateMeasurement(withRows(rows)));

    // Assert
    expect(problems).toEqual([]);
  });

  it('are refused with a cause that is not one of the two', () => {
    // Arrange
    const row = { file: 'app/page.tsx', line: 39, cause: 'late-font' };

    // Act
    const problems = validateMeasurement(withRows([row]));

    // Assert
    expect(problems).toEqual([
      expect.stringMatching(/^workspaces\.1\.dimensions\.visual\.mayShift\.0\.cause: /),
    ]);
  });
});
