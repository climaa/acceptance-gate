import { describe, expect, it } from 'vitest';

import { gapRows } from '@/lib/filter.ts';
import { gapPrompt } from '@/lib/gap-prompt.ts';
import { deriveGaps } from '@/lib/gaps.ts';
import type { UrlSides } from '@/lib/layout-shift.ts';
import type {
  LayoutShift,
  Measurement,
  Paint,
  ShiftSide,
  ShiftUrl,
} from '@/lib/measurement.ts';
import {
  decidePaint,
  paintBandOf,
  paintVerdict,
  seconds,
  slowUrls,
} from '@/lib/paint.ts';
import { validateMeasurement } from '@/lib/validate.ts';
import { workspaceView } from '@/lib/workspace.ts';
import { sample } from './sample';
import { shiftOf, SLUG } from './shift-samples';

/** A paint on the phone, or on both viewports; or the reason there is none. */
type Painted = number | readonly [mobile: number, desktop: number] | string;

function paint(said: Painted, largest?: string): Paint {
  if (typeof said === 'string') return { state: 'unmeasured', reason: said };
  const [mobile, desktop] = typeof said === 'number' ? [said, 0] : said;
  return {
    state: 'measured',
    mobile,
    desktop,
    ...(largest !== undefined && { largest }),
  };
}

/** An address that does not shift, with its paint; `undefined`: no clean load was made. */
const still = (url: string, said?: Painted, largest?: string): ShiftUrl => ({
  state: 'measured',
  url,
  mobile: 0,
  desktop: 0,
  ...(said !== undefined && { paint: paint(said, largest) }),
});

const sides = (
  production?: Painted,
  local?: Painted,
  unreleased: UrlSides['unreleased'] = 'some',
) =>
  ({
    url: '/a',
    ...(production !== undefined && { production: still('/a', production), unreleased }),
    ...(local !== undefined && { local: still('/a', local) }),
  }) satisfies UrlSides;

describe('paintBandOf', () => {
  it.each([
    [0, 'good'],
    [2500, 'good'],
    [2501, 'needs-work'],
    [4000, 'needs-work'],
    [4001, 'poor'],
  ] as const)('%d ms is %s', (ms, band) => {
    // Act
    const read = paintBandOf(ms);

    // Assert
    expect(read).toBe(band);
  });

  it('says a figure in seconds, to one decimal', () => {
    // Arrange & Act & Assert
    expect([seconds(4849), seconds(900), seconds(0)]).toEqual([
      '4.8 s',
      '0.9 s',
      '0.0 s',
    ]);
  });
});

describe('decidePaint', () => {
  it.each([
    ['one side alone, quick', sides(900), false, 'production', false],
    ['one side alone, between the lines', sides(3900), false, 'production', false],
    [
      'one side alone, slow on the desktop',
      sides([100, 4100]),
      true,
      'production',
      false,
    ],
    ['the local side alone', sides(undefined, 4100), true, 'local', false],
    ['both slow', sides(5000, 4100), true, 'local', false],
    ['both quick', sides(900, 800), false, 'local', false],
    ['made quick here, not released', sides(5000, 800), false, 'local', true],
    ['made slow here, not released', sides(800, 5000), true, 'local', false],
    [
      'slow in production alone, nothing unreleased',
      sides(5000, 800, 'none'),
      true,
      'production',
      false,
    ],
    [
      'slow here alone, release unknown',
      sides(800, 5000, 'unknown'),
      true,
      'local',
      false,
    ],
  ])('%s', (_, given, gap, side, fixedNotReleased) => {
    // Act
    const verdict = decidePaint(given);

    // Assert
    expect([verdict.gap, verdict.shown?.side, verdict.fixedNotReleased]).toEqual([
      gap,
      side,
      fixedNotReleased,
    ]);
  });

  it('keeps the other side’s figures beside the one that decides', () => {
    // Act
    const verdict = decidePaint(sides(5000, 800));

    // Assert
    expect(verdict.other).toEqual({
      side: 'production',
      read: { state: 'measured', mobile: 5000, desktop: 0 },
    });
  });

  it('has no figure and no gap when no side read a paint, and says why', () => {
    // Act
    const verdicts = [
      decidePaint(sides('timed out', 'never painted')),
      decidePaint({ url: '/a', production: still('/a'), unreleased: 'none' }),
      decidePaint({ url: '/a', production: { state: 'absent', url: '/a' } }),
    ];

    // Assert
    expect(verdicts).toEqual([
      { url: '/a', gap: false, fixedNotReleased: false, reason: 'timed out' },
      { url: '/a', gap: false, fixedNotReleased: false },
      { url: '/a', gap: false, fixedNotReleased: false },
    ]);
  });

  it('is decided by the side that read one when the other could not', () => {
    // Act
    const verdict = decidePaint(sides(4100, 'timed out'));

    // Assert
    expect(verdict).toMatchObject({
      gap: true,
      shown: { side: 'production' },
      reason: 'timed out',
    });
  });
});

const measuredSide = (
  routes: Record<string, ShiftUrl[]>,
  unmatched: ShiftUrl[] = [],
): ShiftSide => ({
  state: 'measured',
  routes: Object.entries(routes).map(([route, urls]) => ({
    state: 'asked',
    route,
    urls,
  })),
  unmatched: unmatched as Extract<ShiftUrl, { state: 'measured' }>[],
});

/** The sample with these paints on the blog's production side, and the gaps they open. */
function painted(layoutShift: LayoutShift): Measurement {
  const { measurement } = structuredClone(sample());
  const blog = measurement.workspaces.find((ws) => ws.path === 'apps/blog')!;
  Object.assign(blog.dimensions.visual, { layoutShift });
  const gaps = deriveGaps([blog], {}).filter((gap) => gap.kind === 'slow-paint');
  return { ...measurement, gaps: [...measurement.gaps, ...gaps] };
}
const blogOf = (m: Measurement) => m.workspaces.find((ws) => ws.path === 'apps/blog')!;

const SLOW = shiftOf(
  measuredSide(
    {
      [SLUG]: [
        still('/blog/a', [4849, 2100], 'img.hero'),
        still('/blog/b', [900, 5200]),
        still('/blog/c', 1200),
      ],
      '/about': [still('/about', 3900)],
      '/old': [still('/old')],
    },
    [still('/nowhere', 9000)],
  ),
  undefined,
);

describe('paintVerdict', () => {
  it('is one row per route: a slow one by its slowest address, any other by its slowest too', () => {
    // Act
    const routes = paintVerdict(blogOf(painted(SLOW)));

    // Assert
    expect(
      routes.map(({ route, gap, shown, open }) => [
        route,
        gap,
        shown?.url,
        open.map(({ url }) => url),
      ]),
    ).toEqual([
      ['/about', false, '/about', []],
      [SLUG, true, '/blog/b', ['/blog/b', '/blog/a']],
      ['/old', false, '/old', []],
    ]);
  });

  it('is nothing for a workspace with no layout shift recorded', () => {
    // Arrange
    const { measurement } = sample();

    // Act
    const routes = paintVerdict(blogOf(measurement));

    // Assert
    expect(routes).toEqual([]);
  });
});

describe('the slow-paint gap', () => {
  const measurement = painted(SLOW);
  const gaps = measurement.gaps.filter(({ kind }) => kind === 'slow-paint');

  it('is one per route with a slow address, titled by the slowest', () => {
    // Arrange & Act & Assert
    expect(gaps).toEqual([
      {
        id: 'slow-paint:apps/blog:/blog/[slug]',
        dimension: 'visual',
        workspace: '@gate/blog',
        kind: 'slow-paint',
        subject: SLUG,
        title: '@gate/blog: /blog/[slug] paints its largest element in 5.2 s on desktop',
      },
    ]);
  });

  it('is what the validators expect, no more and no less', () => {
    // Arrange
    const { map } = sample();
    const without = {
      ...measurement,
      gaps: measurement.gaps.filter((g) => g.kind !== 'slow-paint'),
    };
    const extra = {
      ...measurement,
      gaps: [
        ...measurement.gaps,
        { ...gaps[0]!, id: 'slow-paint:apps/blog:/about', subject: '/about' },
      ],
    };

    // Act
    const problems = [measurement, without, extra].map((m) =>
      validateMeasurement(m, map).filter((problem) => problem.includes('paint')),
    );

    // Assert
    expect(problems).toEqual([
      [],
      [
        expect.stringContaining(
          'layoutShift: /blog/[slug] paints its largest element past the line and has no slow-paint gap',
        ),
      ],
      [
        expect.stringContaining(
          'no address of /about paints its largest element past the line in @gate/blog',
        ),
      ],
    ]);
  });

  it('names its slow addresses to the command, and leads back to the card', () => {
    // Arrange
    const blog = blogOf(measurement);

    // Act
    const urls = slowUrls(blog, gaps[0]!);
    const row = workspaceView(measurement, 'blog')!
      .gaps.groups.flatMap((group) => group.rows)
      .find(({ kind }) => kind === 'slow-paint')!;

    // Assert
    expect(urls).toEqual([
      { url: '/blog/b', viewport: 'desktop', value: 5200 },
      { url: '/blog/a', viewport: 'mobile', value: 4849, largest: 'img.hero' },
    ]);
    expect(slowUrls(blog, { kind: 'layout-shift', subject: SLUG })).toEqual([]);
    expect(row.seeIn?.href).toBe('#census-shift-title');
    expect(row.prompt).toContain(
      '/blog/a takes 4.8 s on mobile, where its largest element is img.hero',
    );
    expect(gapRows(measurement).find(({ kind }) => kind === 'slow-paint')?.prompt).toBe(
      row.prompt,
    );
  });
});

describe('the command a slow-paint gap copies', () => {
  it('asks to find the cause first, then fix it, and says how to check it again', () => {
    // Arrange
    const urls = [{ url: '/blog/b', value: 5200, viewport: 'desktop' as const }];

    // Act
    const prompt = gapPrompt(
      { kind: 'slow-paint', subject: SLUG, title: 'x', urls },
      'apps/blog',
    );

    // Assert
    expect(prompt).toBe(
      '/sc:improve apps/blog --type performance --safe /blog/[slug] paints its largest element later than 4 s on a clean load (/blog/b takes 5.2 s on desktop): first find why it is late (an image far larger than its box or loaded lazily, a font that holds the text back, data or a script the first paint waits for), then fix that cause alone, without changing what the page draws. Re-check it locally from an acceptance-gate checkout: node apps/census/scripts/layout-shift.mjs --app apps/blog --source local --root <this checkout> --in <in.json> --out <out.json>, where in.json holds {"serve": <the serve entry of the app>, "routes": {"local":["/blog/[slug]"]}, "asked": ["/blog/b"]} and the serve entry is in apps/census/serve.json or this checkout\'s census.config.json; each address\'s paint is in out.json',
    );
  });

  it('names no address when none is given', () => {
    // Act
    const prompt = gapPrompt(
      { kind: 'slow-paint', subject: '/a', title: 'x' },
      'apps/blog',
    );

    // Assert
    expect(prompt).toContain('on a clean load: first find');
  });
});
