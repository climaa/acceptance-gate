import { describe, expect, it } from 'vitest';

import {
  CONDITIONS,
  CONTROL_PAGES,
  controlProblem,
  paintControlProblem,
  paintRecord,
  type PaintLoad,
  paintToRepeat,
  cutAt,
  documentProblem,
  imagesByUrl,
  isMissed,
  isStreamed,
  loadProblem,
  nextToPlace,
  recorded,
  reservesSize,
  shiftSide,
  toRepeat,
  urlLimit,
  waitsItsTurn,
  type Load,
  type LoadFacts,
  type PageImage,
  type ViewportName,
} from '@/lib/collect/layout-shift.ts';

/** Both viewports of one URL, in one pass. */
const read = (url: string, mobile: number, desktop = 0, extra: object = {}): Load[] => [
  { url, viewport: 'mobile', value: mobile, ...extra },
  { url, viewport: 'desktop', value: desktop, ...extra },
];
const failed = (url: string, reason: string, status?: number): Load[] =>
  (['mobile', 'desktop'] as const).map((viewport) => ({ url, viewport, reason, status }));

describe('urlLimit', () => {
  it.each([
    ['a short page', 800, 31_000],
    ['a page of seventeen viewports', 17 * 844, 47_000],
    ['a page no limit would fit', 400 * 844, 180_000],
  ])('gives %s its time', (_what, height, expected) => {
    // Arrange & Act
    const limit = urlLimit(height, 844);

    // Assert
    expect(limit).toBe(expected);
  });
});

describe('isStreamed', () => {
  it.each([
    ['none of the headers', {}, true],
    ['prerendered and an etag', { 'x-nextjs-prerender': '1', etag: '"1"' }, false],
    ['prerendered and no etag', { 'x-nextjs-prerender': '1' }, true],
    ['only the postponed one', { 'x-nextjs-postponed': '1' }, true],
    ['only an etag', { etag: '"1"' }, true],
    [
      'prerendered, postponed and an etag',
      { 'x-nextjs-prerender': '1', 'x-nextjs-postponed': '1', etag: '"1"' },
      true,
    ],
  ])('with %s', (_what, headers, expected) => {
    // Arrange & Act
    const streamed = isStreamed(headers);

    // Assert
    expect(streamed).toBe(expected);
  });
});

describe('cutAt', () => {
  const SHELL = '<main>é</main>';
  const BOOTSTRAP = '<script id="_R_">go()</script>';
  const LATE = '<div hidden id="S:0">late</div>';

  it.each([
    [
      'right after the bootstrap script',
      `${SHELL}${BOOTSTRAP}<i></i>${LATE}`,
      `${SHELL}${BOOTSTRAP}`,
    ],
    [
      'at the segment when no bootstrap comes before it',
      `${SHELL}${LATE}${BOOTSTRAP}`,
      SHELL,
    ],
    ['at the segment when there is no bootstrap', `${SHELL}${LATE}`, SHELL],
  ])('cuts %s', (_what, html, shell) => {
    // Arrange
    const body = Buffer.from(html);

    // Act
    const cut = cutAt(body);

    // Assert
    expect(body.subarray(0, cut).toString()).toBe(shell);
  });

  it('cuts nothing when nothing comes late', () => {
    // Arrange & Act
    const cut = cutAt(Buffer.from(`${SHELL}${BOOTSTRAP}`));

    // Assert
    expect(cut).toBe(-1);
  });
});

describe('reservesSize', () => {
  it.each([
    ['a length', 'auto', '200px', 'auto', true],
    ['a ratio and a width', '100%', 'auto', 'auto 4 / 3', true],
    ['a ratio whose width is left to the image', 'auto', 'auto', 'auto 4 / 3', false],
    ['nothing', 'auto', 'auto', 'auto', false],
    ['a percentage of an unknown height', '100%', '50%', 'auto', false],
  ])('with %s', (_what, width, height, ratio, expected) => {
    // Arrange & Act
    const reserved = reservesSize({ width, height, ratio });

    // Assert
    expect(reserved).toBe(expected);
  });
});

const VIEW = { width: 390, height: 844, scrollY: 1000 };
const image = (url: string, top: number, size: Partial<PageImage> = {}): PageImage => ({
  url,
  width: 'auto',
  height: 'auto',
  ratio: 'auto',
  box: { top, bottom: top, left: 0, right: 390 },
  ...size,
});

describe('imagesByUrl', () => {
  it('says where an image is on the page and whether it is in view', () => {
    // Arrange
    const images = [
      image('/in', 100),
      image('/below', 900),
      image('/kept', 0, { height: '9px' }),
    ];

    // Act
    const byUrl = imagesByUrl(images, VIEW);

    // Assert
    expect(Object.fromEntries(byUrl)).toEqual({
      '/in': { box: true, reserved: false, inView: true, top: 1100 },
      '/below': { box: true, reserved: false, inView: false, top: 1900 },
      '/kept': { box: true, reserved: true, inView: true, top: 1000 },
    });
  });

  it('takes an image with no box for one that moves nothing', () => {
    // Arrange & Act
    const byUrl = imagesByUrl([image('/hidden', 0, { box: undefined })], VIEW);

    // Assert
    expect(waitsItsTurn(byUrl.get('/hidden'))).toBe(false);
  });

  it('makes a URL drawn twice wait when one of the two keeps no space', () => {
    // Arrange
    const images = [
      image('/twice', 900, { height: '9px' }),
      image('/twice', 50),
      image('/twice', 0, { box: undefined }),
    ];

    // Act
    const byUrl = imagesByUrl(images, VIEW);

    // Assert
    expect(byUrl.get('/twice')).toEqual({
      box: true,
      reserved: false,
      inView: true,
      top: 1050,
    });
  });
});

describe('nextToPlace', () => {
  const images = imagesByUrl(
    [
      image('/low', 3000),
      image('/mid', 500),
      image('/high', 300),
      image('/kept', 0, { height: '9px' }),
    ],
    { ...VIEW, scrollY: 0 },
  );
  const waiting = ['/low', '/mid', '/high', '/kept', '/unseen'];

  it('is the highest late image, with its slot at the fixed height', () => {
    // Arrange & Act
    const next = nextToPlace(waiting, images, 844);

    // Assert
    expect(next).toEqual({ url: '/high', top: 300 - CONDITIONS.imageTop });
  });

  it('is none when every late image is further down', () => {
    // Arrange & Act
    const next = nextToPlace(['/low', '/kept'], images, 844);

    // Assert
    expect(next).toBeUndefined();
  });
});

describe('isMissed', () => {
  it.each([
    ['image', 'https://cdn.example.com/a.png', true],
    ['font', 'https://fonts.example.com/a.woff2', true],
    ['fetch', 'https://api.example.com/a', true],
    ['xhr', 'https://api.example.com/a', true],
    ['stylesheet', 'https://fonts.example.com/css', true],
    ['script', 'https://giscus.app/client.js', false],
    ['document', 'https://giscus.app/widget', false],
    ['fetch', 'https://cdn.example.com/player.wasm', false],
    ['fetch', 'http://127.0.0.1:4000/_vercel/insights/view', false],
  ])('a blocked %s of %s', (type, url, expected) => {
    // Arrange & Act
    const missed = isMissed({ type, url });

    // Assert
    expect(missed).toBe(expected);
  });
});

describe('documentProblem', () => {
  const PAGE = { status: 200, notFound: false, compressed: false };

  it.each([
    ['no answer', undefined, 'did not answer'],
    ['a 500', { ...PAGE, status: 500 }, 'answered 500'],
    [
      'a redirect out of the site',
      { ...PAGE, status: 307, location: 'https://login.example.com/' },
      'redirects to https://login.example.com/',
    ],
    [
      'a 200 that is the not-found page',
      { ...PAGE, notFound: true },
      'answered with the not-found page',
    ],
    ['compressed HTML', { ...PAGE, compressed: true }, 'sent its HTML compressed'],
  ])('refuses %s', (_what, document, expected) => {
    // Arrange & Act
    const problem = documentProblem(document);

    // Assert
    expect(problem).toBe(expected);
  });

  it('accepts a page', () => {
    // Arrange & Act
    const problem = documentProblem(PAGE);

    // Assert
    expect(problem).toBeUndefined();
  });
});

describe('loadProblem', () => {
  const GOOD: LoadFacts = {
    asked: '/a',
    ended: '/a',
    calls: 1,
    tooSoon: false,
    held: [],
    failed: [],
    blocked: [{ type: 'script', url: 'https://giscus.app/client.js' }],
  };

  it('is none when every condition holds', () => {
    // Arrange & Act
    const problem = loadProblem(GOOD);

    // Assert
    expect(problem).toBeUndefined();
  });

  it.each([
    ['another address', { ended: '/b' }, 'redirects to /b'],
    ['a library that never called back', { calls: 0 }, 'never painted'],
    [
      'a paint that came after the release',
      { tooSoon: true },
      'painted later than 5 s, after its late responses',
    ],
    ['a response still held', { held: ['/a.png'] }, 'never released /a.png'],
    [
      'a response that broke off',
      { failed: ['/a.png (x)'] },
      'did not finish /a.png (x)',
    ],
    [
      'an image it was not allowed',
      { blocked: [{ type: 'image', url: 'https://cdn.example.com/a.png' }] },
      'needs image from cdn.example.com',
    ],
  ])('names %s', (_what, facts, expected) => {
    // Arrange & Act
    const problem = loadProblem({ ...GOOD, ...facts });

    // Assert
    expect(problem).toBe(expected);
  });
});

describe('recorded', () => {
  it.each([
    [0.1004, 0.1],
    [0.1005, 0.101],
    [0.2504, 0.25],
    [0.2505, 0.251],
  ])('rounds %d once, to %d', (value, expected) => {
    // Arrange & Act
    const rounded = recorded(value);

    // Assert
    expect(rounded).toBe(expected);
  });
});

describe('toRepeat', () => {
  const ROUTES = ['/', '/blog/[slug]'];

  it("repeats a URL at 0.05 on either viewport, and each route's worst", () => {
    // Arrange
    const first = [
      ...read('/', 0),
      ...read('/blog/a', 0.049),
      ...read('/blog/b', 0.02),
      ...read('/blog/c', 0, 0.05),
    ];

    // Act
    const urls = toRepeat(first, ROUTES);

    // Assert
    expect(urls.sort()).toEqual(['/', '/blog/c']);
  });

  it('repeats a URL at 0.049 only as the worst of its route', () => {
    // Arrange
    const first = [...read('/blog/a', 0.049), ...read('/blog/b', 0.02)];

    // Act
    const urls = toRepeat(first, ROUTES);

    // Assert
    expect(urls).toEqual(['/blog/a']);
  });

  it('repeats neither a URL that was not read nor a low one no route answers', () => {
    // Arrange
    const first = [...failed('/blog/a', 'timed out'), ...read('/feed', 0.01)];

    // Act
    const urls = toRepeat(first, ROUTES);

    // Assert
    expect(urls).toEqual([]);
  });
});

describe('shiftSide', () => {
  const ROUTES = ['/blog/[slug]'];
  const side = { routes: ROUTES, sitemap: ['/blog/a', '/blog/b', '/blog/c'] };
  const of = (urls: string[]) => ({ urls, routes: ROUTES, side });

  it('keeps the highest of three passes that disagree, and what moved in it', () => {
    // Arrange
    const loads = [
      ...read('/blog/a', 0.0996, 0.01, { moved: 'p.first' }),
      ...read('/blog/a', 0.1005, 0.01, { moved: 'p.second' }),
      ...read('/blog/a', 0.1, 0.02, { moved: 'p.third' }),
    ];

    // Act
    const result = shiftSide(loads, of(['/blog/a']));

    // Assert
    expect(result).toEqual({
      state: 'measured',
      routes: [
        {
          state: 'asked',
          route: '/blog/[slug]',
          urls: [
            {
              state: 'measured',
              url: '/blog/a',
              mobile: 0.101,
              desktop: 0.02,
              moved: 'p.second',
            },
          ],
        },
      ],
      unmatched: [],
    });
  });

  it("names the worse viewport's element", () => {
    // Arrange
    const loads: Load[] = [
      { url: '/blog/a', viewport: 'mobile', value: 0.01, moved: 'p.phone' },
      { url: '/blog/a', viewport: 'desktop', value: 0.02, moved: 'p.desktop' },
    ];

    // Act
    const result = shiftSide(loads, of(['/blog/a']));

    // Assert
    expect(result).toHaveProperty('routes.0.urls.0.moved', 'p.desktop');
  });

  it('keeps one unmeasured URL, with its reason, beside two measured ones', () => {
    // Arrange
    const loads = [
      ...read('/blog/a', 0),
      ...failed('/blog/b', 'timed out'),
      ...read('/blog/c', 0.02),
    ];

    // Act
    const result = shiftSide(loads, of(['/blog/a', '/blog/b', '/blog/c']));

    // Assert
    expect(result).toHaveProperty('routes.0.urls', [
      { state: 'measured', url: '/blog/a', mobile: 0, desktop: 0 },
      { state: 'unmeasured', url: '/blog/b', reason: 'timed out' },
      { state: 'measured', url: '/blog/c', mobile: 0.02, desktop: 0 },
    ]);
  });

  it('measures no URL that only one viewport read', () => {
    // Arrange
    const loads: Load[] = [
      { url: '/blog/a', viewport: 'mobile', value: 0 },
      { url: '/blog/a', viewport: 'desktop', reason: 'timed out' },
    ];

    // Act
    const result = shiftSide(loads, of(['/blog/a']));

    // Assert
    expect(result).toHaveProperty('routes.0.urls', [
      { state: 'unmeasured', url: '/blog/a', reason: 'timed out' },
    ]);
  });

  it('does not take one good pass for a figure when the others failed', () => {
    // Arrange
    const loads = [
      ...read('/blog/a', 0.02),
      ...failed('/blog/a', 'timed out'),
      ...failed('/blog/a', 'timed out'),
    ];

    // Act
    const result = shiftSide(loads, of(['/blog/a']));

    // Assert
    expect(result).toHaveProperty('routes.0.urls', [
      { state: 'unmeasured', url: '/blog/a', reason: 'timed out' },
    ]);
  });

  it('needs every pass of either viewport for a figure on the line', () => {
    // Arrange
    const loads: Load[] = [
      ...read('/blog/a', 0.1),
      ...read('/blog/a', 0.1),
      { url: '/blog/a', viewport: 'mobile', value: 0.1 },
      { url: '/blog/a', viewport: 'desktop', reason: 'timed out' },
    ];

    // Act
    const result = shiftSide(loads, of(['/blog/a']));

    // Assert
    expect(result).toHaveProperty('routes.0.urls', [
      { state: 'unmeasured', url: '/blog/a', reason: 'timed out' },
    ]);
  });

  it('keeps a figure over the line, whatever the other passes failed at', () => {
    // Arrange
    const loads = [...read('/blog/a', 0.139), ...failed('/blog/a', 'timed out')];

    // Act
    const result = shiftSide(loads, of(['/blog/a']));

    // Assert
    expect(result).toHaveProperty('routes.0.urls', [
      { state: 'measured', url: '/blog/a', mobile: 0.139, desktop: 0 },
    ]);
  });

  it('states absent a URL its side no longer has', () => {
    // Arrange
    const loads = [...failed('/blog/gone', 'answered 404', 404), ...read('/blog/a', 0)];

    // Act
    const result = shiftSide(loads, of(['/blog/gone', '/blog/a']));

    // Assert
    expect(result).toHaveProperty('routes.0.urls.0', {
      state: 'absent',
      url: '/blog/gone',
    });
  });

  it('never states absent a skipped URL, whatever its side’s sitemap lists', () => {
    // Arrange
    const loads = failed('/blog/gone', 'skipped: built from fixture posts').map(
      (load) => ({ ...load, skipped: true }) as Load,
    );

    // Act
    const result = shiftSide(loads, of(['/blog/gone']));

    // Assert
    expect(result).toHaveProperty('routes.0.urls', [
      {
        state: 'unmeasured',
        url: '/blog/gone',
        reason: 'skipped: built from fixture posts',
      },
    ]);
  });

  it('says a URL was not asked for, when its side cannot state it absent', () => {
    // Arrange
    const unknown = { urls: ['/blog/new'], routes: ROUTES, side: { sitemap: [] } };

    // Act
    const result = shiftSide([], unknown);

    // Assert
    expect(result).toHaveProperty('routes.0.urls.0', {
      state: 'unmeasured',
      url: '/blog/new',
      reason: 'not asked for: only the other side lists it',
    });
  });

  it('keeps apart an address no route answers, with its figures or its reason', () => {
    // Arrange
    const loads = [...read('/feed', 0.2), ...failed('/old', 'answered 404', 404)];

    // Act
    const result = shiftSide(loads, of(['/feed', '/old']));

    // Assert
    expect(result).toHaveProperty('unmatched', [
      { state: 'measured', url: '/feed', mobile: 0.2, desktop: 0 },
      { state: 'unmeasured', url: '/old', reason: 'answered 404' },
    ]);
  });

  it('gives a route with no known URL its reason, never a 0', () => {
    // Arrange & Act
    const result = shiftSide([], of([]));

    // Assert
    expect(result).toHaveProperty('routes', [
      {
        state: 'not-asked',
        route: '/blog/[slug]',
        reason: 'No known URL: neither the sitemap nor the config names one',
      },
    ]);
  });

  it('groups a URL under the route the server says it matched, in order', () => {
    // Arrange
    const routes = ['/[locale]/work', '/[locale]'];
    const loads = [
      ...read('/', 0.01, 0, { matched: '/en' }),
      ...read('/en/work', 0.02, 0),
      ...read('/en', 0.03, 0),
    ];

    // Act
    const result = shiftSide(loads, {
      urls: ['/', '/en/work', '/en'],
      routes,
      side: { routes, sitemap: [] },
    });

    // Assert
    expect(
      result.state === 'measured' &&
        result.routes.map((r) => [r.route, r.state === 'asked' && r.urls.length]),
    ).toEqual([
      ['/[locale]', 2],
      ['/[locale]/work', 1],
    ]);
  });
});

describe('controlProblem', () => {
  const control = CONTROL_PAGES.find((page) => page.file === 'control.html')!;
  const refused = CONTROL_PAGES.find((page) => page.file === 'never-paints.html')!;
  const reading = (value: number, viewport: ViewportName = 'mobile'): Load => ({
    url: '/control.html',
    viewport,
    value,
  });

  it.each([
    ['0', 0, 'control.html (mobile) read 0, not 0.168'],
    ['low', 0.16, 'control.html (mobile) read 0.16, not 0.168'],
    ['high', 0.336, 'control.html (mobile) read 0.336, not 0.168'],
  ])('refuses a reading that is %s', (_what, value, expected) => {
    // Arrange & Act
    const problem = controlProblem(control, reading(value));

    // Assert
    expect(problem).toBe(expected);
  });

  it.each([
    ['mobile', 0.1683],
    ['desktop', 0.1172],
  ] as const)('accepts the right one on %s', (viewport, value) => {
    // Arrange & Act
    const problem = controlProblem(control, reading(value, viewport));

    // Assert
    expect(problem).toBeUndefined();
  });

  it('refuses a control page that was not read', () => {
    // Arrange & Act
    const problem = controlProblem(control, {
      url: '/control.html',
      viewport: 'mobile',
      reason: 'timed out',
    });

    // Assert
    expect(problem).toBe('control.html (mobile) was not read: timed out');
  });

  it('refuses a figure for a page that has none, even a 0', () => {
    // Arrange & Act
    const problem = controlProblem(refused, reading(0));

    // Assert
    expect(problem).toBe('never-paints.html (mobile) read 0, not refused');
  });

  it('accepts that page with a reason and no figure', () => {
    // Arrange & Act
    const problem = controlProblem(refused, {
      url: '/never-paints.html',
      viewport: 'mobile',
      reason: 'never painted',
    });

    // Assert
    expect(problem).toBeUndefined();
  });
});

/** Both viewports of one URL's clean load. */
const painted = (
  url: string,
  mobile: number,
  desktop: number,
  largest = 'h1',
): PaintLoad[] => [
  { url, viewport: 'mobile', paint: mobile, largest: `${largest}.mobile` },
  { url, viewport: 'desktop', paint: desktop, largest: `${largest}.desktop` },
];

describe('paintRecord', () => {
  it('keeps the quicker of two readings at each viewport, and the slower viewport’s element', () => {
    // Arrange
    const loads = [...painted('/a', 3100.4, 900), ...painted('/a', 2600.6, 950)];

    // Act
    const record = paintRecord(loads);

    // Assert
    expect(record).toEqual({
      state: 'measured',
      mobile: 2601,
      desktop: 900,
      largest: 'h1.mobile',
    });
  });

  it('gives no figure when a viewport was never read, and says why', () => {
    // Arrange
    const loads: PaintLoad[] = [
      { url: '/a', viewport: 'mobile', paint: 800 },
      { url: '/a', viewport: 'desktop', reason: 'timed out' },
    ];

    // Act
    const record = paintRecord(loads);

    // Assert
    expect(record).toEqual({ state: 'unmeasured', reason: 'timed out' });
  });

  it('names no element when the page’s largest has no selector', () => {
    // Arrange
    const loads: PaintLoad[] = [
      { url: '/a', viewport: 'mobile', paint: 800 },
      { url: '/a', viewport: 'desktop', paint: 700 },
    ];

    // Act
    const record = paintRecord(loads);

    // Assert
    expect(record).toEqual({ state: 'measured', mobile: 800, desktop: 700 });
  });

  it('is nothing for a URL no clean load was made of', () => {
    // Act
    const record = paintRecord([]);

    // Assert
    expect(record).toBeUndefined();
  });
});

describe('paintToRepeat', () => {
  it('names once each URL over the first line at a viewport, and no other', () => {
    // Arrange
    const first: PaintLoad[] = [
      ...painted('/slow', 2501, 2600),
      ...painted('/at-the-line', 2500, 100),
      { url: '/lost', viewport: 'mobile', reason: 'timed out' },
    ];

    // Act
    const urls = paintToRepeat(first);

    // Assert
    expect(urls).toEqual(['/slow']);
  });
});

describe('shiftSide with clean loads', () => {
  it('keeps each URL’s largest paint beside its shift, and none where none was read', () => {
    // Arrange
    const routes = ['/blog/[slug]'];
    const side = { routes, sitemap: ['/blog/a', '/blog/b'] };
    const loads = [...read('/blog/a', 0.2), ...read('/blog/b', 0)];

    // Act
    const result = shiftSide(
      loads,
      { urls: ['/blog/a', '/blog/b'], routes, side },
      painted('/blog/a', 1000, 800),
    );

    // Assert
    expect(result).toMatchObject({
      routes: [
        {
          urls: [
            { url: '/blog/a', mobile: 0.2, paint: { state: 'measured', mobile: 1000 } },
            { url: '/blog/b', mobile: 0 },
          ],
        },
      ],
    });
    expect(JSON.stringify(result)).not.toContain(
      '"/blog/b","mobile":0,"desktop":0,"paint"',
    );
  });
});

describe('paintControlProblem', () => {
  const paints = CONTROL_PAGES.find(({ file }) => file === 'control.html')!;
  const never = CONTROL_PAGES.find(({ file }) => file === 'never-paints.html')!;
  const load = (extra: object) =>
    ({ url: '/x', viewport: 'mobile', ...extra }) as PaintLoad;

  it.each([
    [
      'a page read within the line that names its element',
      paints,
      { paint: 300, largest: 'p' },
      undefined,
    ],
    [
      'a page that was not read',
      paints,
      { reason: 'timed out' },
      'control.html (mobile, clean) was not read: timed out',
    ],
    [
      'a page that names no element',
      paints,
      { paint: 300 },
      'control.html (mobile, clean) names no element',
    ],
    [
      'a page read over the line',
      paints,
      { paint: 2600.4, largest: 'p' },
      'control.html (mobile, clean) read 2600 ms',
    ],
    ['a page that never paints, refused', never, { reason: 'never painted' }, undefined],
    [
      'a page that never paints, timed',
      never,
      { paint: 10 },
      'never-paints.html (mobile, clean) read 10 ms, not refused',
    ],
  ])('of %s', (_, page, read, expected) => {
    // Act
    const problem = paintControlProblem(page, load(read));

    // Assert
    expect(problem).toBe(expected);
  });
});
