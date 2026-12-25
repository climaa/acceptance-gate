import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONDITIONS, CONTROL_PAGES, type Load } from '@/lib/collect/layout-shift.ts';

type Job = {
  until?: number;
  origin: string;
  url: string;
  viewport: 'mobile' | 'desktop';
  styles?: number;
  clean?: boolean;
};
type Outcome = Pick<Load, 'value' | 'reason'> & { status?: number; moved?: string };
type Painted = { paint?: number; largest?: string; reason?: string };

const fake = vi.hoisted(() => ({
  launch: vi.fn(),
  measureUrl: vi.fn(),
  close: vi.fn(async () => undefined),
}));
vi.mock('@gate/visual-diff/capture', () => ({ launchBrowser: fake.launch }));
vi.mock('../scripts/layout-shift/page.mjs', () => ({ measureUrl: fake.measureUrl }));

const { main, pooled } = await import('../scripts/layout-shift.mjs');

const SITE = 'https://site.example.com';
let dir: string;
let lines: string[];
let sitemap: () => Response;

/** What each control page should read. */
const control = ({ url, viewport }: Job): Outcome => {
  const page = CONTROL_PAGES.find(({ file }) => url === `/${file}`)!;
  return page.expected ? { value: page.expected[viewport] } : { reason: 'never painted' };
};

/** What each control page's clean load should read. */
const cleanControl = (job: Job): Painted =>
  control(job).reason === undefined
    ? { paint: 300, largest: 'p.text' }
    : { reason: 'never painted' };

/** What a clean load reads of the app, unless a case says otherwise. */
let paints: (job: Job) => Painted;

/** The measurer reads what `site` says of the app, and the control pages as they are. */
function readings(
  site: (job: Job) => Outcome,
  controls = control,
  cleanControls = cleanControl,
) {
  const shifted = (job: Job) => (job.origin === SITE ? site(job) : controls(job));
  const painted = (job: Job) => (job.origin === SITE ? paints(job) : cleanControls(job));
  fake.measureUrl.mockImplementation(async (_browser: unknown, job: Job) => ({
    load: {
      url: job.url,
      viewport: job.viewport,
      ...(job.clean ? painted(job) : shifted(job)),
    },
    delayed: { image: 1 },
    placed: 0,
    blocked: [{ type: 'script', url: 'https://giscus.app/client.js' }],
  }));
}

const fromSite = () =>
  fake.measureUrl.mock.calls
    .map(([, job]) => job as Job)
    .filter((job) => job.origin === SITE);
/** The loads that read the shift, and those that read the largest paint. */
const asked = () => fromSite().filter((job) => !job.clean);
const askedClean = () => fromSite().filter((job) => job.clean);

/** What `JSON.parse` gives: the written side, read as loosely as it always was here. */
type Json = ReturnType<typeof JSON.parse>;

/** A side without its largest paints: what the cases about the shift compare. */
function shiftsOf(side: Json): Json {
  const bare = ({ paint: _paint, ...url }: { paint?: unknown }) => url;
  if (side.routes === undefined) return side;
  return {
    ...side,
    routes: side.routes.map((route: { urls?: object[] }) =>
      route.urls ? { ...route, urls: route.urls.map(bare) } : route,
    ),
    unmatched: side.unmatched.map(bare),
  };
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'layout-shift-'));
  lines = [];
  vi.spyOn(console, 'log').mockImplementation((line) => void lines.push(line));
  fake.launch.mockResolvedValue({ close: fake.close });
  sitemap = () => new Response(`<loc>${SITE}/blog/a</loc><loc>${SITE}/blog/b</loc>`);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => sitemap()),
  );
  paints = () => ({ paint: 1200.4, largest: 'h1.title' });
  readings(() => ({ value: 0 }));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const INPUT = {
  serve: { url: `${SITE}/` },
  routes: {
    local: ['/', '/blog/[slug]', '/new'],
    production: ['/', '/blog/[slug]'],
  },
};

/** The production command over `input`, written to a file. */
async function inputArgs(input: object) {
  const file = path.join(dir, 'in.json');
  writeFileSync(file, JSON.stringify(input));
  const out = path.join(dir, 'out.json');
  return ['--app', 'apps/blog', '--source', 'production', '--in', file, '--out', out];
}

/** Runs the app command over `input`; the exit code and the side it wrote. */
async function runApp(input: object = INPUT, ...flags: string[]) {
  const code = await main([...(await inputArgs(input)), ...flags]);
  const whole = JSON.parse(readFileSync(path.join(dir, 'out.json'), 'utf8'));
  return { code, side: shiftsOf(whole), whole };
}

describe('main --self-check', () => {
  it('exits 0 when every control page reads its figure', async () => {
    // Arrange & Act
    const code = await main(['--self-check']);

    // Assert
    expect(code).toBe(0);
    expect(fake.close).toHaveBeenCalledOnce();
  });

  it('reads the pages that paint late a second time, with their styles held', async () => {
    // Arrange & Act
    await main(['--self-check']);

    // Assert
    const held = fake.measureUrl.mock.calls.filter(([, job]) => job.styles === 800);
    expect(held).toHaveLength(CONTROL_PAGES.filter((p) => p.paintsLate).length * 2);
  });

  it('reads the pages kept for it once more with nothing held', async () => {
    // Arrange & Act
    await main(['--self-check']);

    // Assert
    const clean = fake.measureUrl.mock.calls
      .map(([, job]) => job as Job)
      .filter((job) => job.clean);
    expect(clean.map(({ url, viewport }) => `${url} ${viewport}`)).toEqual([
      '/control.html mobile',
      '/control.html desktop',
      '/never-paints.html mobile',
      '/never-paints.html desktop',
    ]);
  });

  it('exits 1 when a clean load times a page that never paints', async () => {
    // Arrange
    readings(
      () => ({ value: 0 }),
      control,
      () => ({ paint: 300, largest: 'p.text' }),
    );

    // Act
    const code = await main(['--self-check']);

    // Assert
    expect(code).toBe(1);
    expect(lines).toContain(
      'The control failed: never-paints.html (mobile, clean) read 300 ms, not refused',
    );
  });

  it('exits 1 when the control reads as the still page does', async () => {
    // Arrange
    readings(
      () => ({ value: 0 }),
      (job) => (job.url === '/control.html' ? { value: 0 } : control(job)),
    );

    // Act
    const code = await main(['--self-check']);

    // Assert
    expect(code).toBe(1);
    expect(lines).toContain(
      'The control failed: control.html (mobile) read 0, not 0.168',
    );
  });
});

describe('main --app', () => {
  it('reads each URL once more with nothing held, and keeps its largest paint beside its shift', async () => {
    // Arrange & Act
    const { whole } = await runApp(INPUT, '--checked');

    // Assert
    const [url] = whole.routes.find(({ route }: { route: string }) => route === '/').urls;
    expect(url.paint).toEqual({
      state: 'measured',
      mobile: 1200,
      desktop: 1200,
      largest: 'h1.title',
    });
    expect(askedClean()).toHaveLength(new Set(asked().map(({ url }) => url)).size * 2);
    expect(lines).toContain('/ mobile, clean: largest paint 1200 ms');
  });

  it('reads again a paint over the first line, and keeps the quicker', async () => {
    // Arrange
    let reads = 0;
    paints = ({ url }) => {
      if (url !== '/') return { paint: 900, largest: 'h1.title' };
      reads += 1;
      return { paint: reads > 2 ? 2400 : 3100, largest: 'img.hero' };
    };

    // Act
    const { whole } = await runApp(INPUT, '--checked');

    // Assert
    const [url] = whole.routes.find(({ route }: { route: string }) => route === '/').urls;
    expect(url.paint).toMatchObject({ mobile: 2400, desktop: 2400 });
    expect(askedClean().filter((job) => job.url === '/')).toHaveLength(4);
    expect(askedClean().filter((job) => job.url === '/blog/a')).toHaveLength(2);
  });

  it('says why a largest paint is not known, and keeps the shift', async () => {
    // Arrange
    paints = () => ({ reason: 'timed out' });

    // Act
    const { whole } = await runApp(INPUT, '--checked');

    // Assert
    const [url] = whole.routes.find(({ route }: { route: string }) => route === '/').urls;
    expect(url).toMatchObject({
      state: 'measured',
      mobile: 0,
      paint: { state: 'unmeasured', reason: 'timed out' },
    });
  });

  it('writes the side: every URL with its figures, and what the code lacks as absent', async () => {
    // Arrange
    readings(({ url }) =>
      url === '/blog/a' ? { value: 0.1734, moved: 'p' } : { value: 0 },
    );

    // Act
    const { code, side } = await runApp();

    // Assert
    expect(code).toBe(0);
    expect(side).toEqual({
      state: 'measured',
      routes: [
        {
          state: 'asked',
          route: '/',
          urls: [{ state: 'measured', url: '/', mobile: 0, desktop: 0 }],
        },
        {
          state: 'asked',
          route: '/blog/[slug]',
          urls: [
            {
              state: 'measured',
              url: '/blog/a',
              mobile: 0.173,
              desktop: 0.173,
              moved: 'p',
            },
            { state: 'measured', url: '/blog/b', mobile: 0, desktop: 0 },
          ],
        },
        { state: 'asked', route: '/new', urls: [{ state: 'absent', url: '/new' }] },
      ],
      unmatched: [],
    });
  });

  it('asks three times for what moved and for each worst, once for the rest, never for an absent one', async () => {
    // Arrange
    readings(({ url }) => ({ value: url === '/blog/a' ? 0.06 : 0 }));

    // Act
    await runApp();

    // Assert
    const times = (url: string) =>
      asked().filter((job) => job.url === url && job.viewport === 'mobile').length;
    expect([times('/blog/a'), times('/'), times('/blog/b'), times('/new')]).toEqual([
      3, 3, 1, 0,
    ]);
  });

  it("gives every load the app's own limit", async () => {
    // Arrange
    const latest = Date.now() + CONDITIONS.app;

    // Act
    await runApp(INPUT, '--checked');

    // Assert
    const limits = asked().map((job) => job.until! - latest);
    expect(Math.min(...limits)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...limits)).toBeLessThan(60_000);
  });

  it('asks for a URL the published code answers with a more general route', async () => {
    // Arrange
    sitemap = () => new Response(`<loc>${SITE}/about</loc>`);
    const routes = { local: ['/[slug]', '/about'], production: ['/[slug]'] };

    // Act
    const { side } = await runApp({ ...INPUT, routes }, '--checked');

    // Assert
    expect(side.routes).toContainEqual({
      state: 'asked',
      route: '/about',
      urls: [{ state: 'measured', url: '/about', mobile: 0, desktop: 0 }],
    });
  });

  it('logs the passes of a URL, what was late, what was blocked and what moved', async () => {
    // Arrange
    readings(() => ({ value: 0.06, moved: '#main>p' }));

    // Act
    await runApp({ serve: { url: SITE }, routes: { local: ['/'] } }, '--checked');

    // Assert
    expect(lines).toContain('/ mobile: 0.06 · 0.06 · 0.06');
    expect(lines).toContain('  delayed 1 image; placed 0');
    expect(lines).toContain('  blocked script giscus.app');
    expect(lines).toContain('  moved #main>p');
  });

  it('asks nothing of the site when the control fails', async () => {
    // Arrange
    readings(
      () => ({ value: 0 }),
      () => ({ value: 0 }),
    );

    // Act
    const { code, side } = await runApp();

    // Assert
    expect(code).toBe(1);
    expect(side).toEqual({
      state: 'unmeasured',
      reason: 'the control failed: control.html (mobile) read 0, not 0.168',
    });
    expect(asked()).toEqual([]);
  });

  it('skips the control for a caller that has just run it', async () => {
    // Arrange & Act
    await runApp(INPUT, '--checked');

    // Assert
    expect(fake.measureUrl.mock.calls).toHaveLength(fromSite().length);
  });

  it('measures the known routes of a site with no sitemap', async () => {
    // Arrange
    sitemap = () => new Response('Not found', { status: 404 });

    // Act
    const { side } = await runApp(INPUT, '--checked');

    // Assert
    expect(side.routes.map((r: { state: string }) => r.state)).toEqual([
      'asked',
      'not-asked',
      'asked',
    ]);
  });

  it.each([
    [
      'a sitemap that fails',
      () => new Response('', { status: 503 }),
      'the sitemap answered 503',
    ],
    [
      'a site that is down',
      () => {
        throw new TypeError('fetch failed', { cause: new Error('connect ECONNREFUSED') });
      },
      'connect ECONNREFUSED',
    ],
  ])('leaves the side unmeasured for %s', async (_what, answer, reason) => {
    // Arrange
    sitemap = answer;

    // Act
    const { code, side } = await runApp(INPUT, '--checked');

    // Assert
    expect({ code, side }).toEqual({ code: 1, side: { state: 'unmeasured', reason } });
  });

  it('says there is no browser, and how to install one', async () => {
    // Arrange
    fake.launch.mockRejectedValue(
      new Error("browserType.launch: Executable doesn't exist"),
    );

    // Act
    const { code, side } = await runApp();

    // Assert
    expect({ code, side }).toEqual({
      code: 1,
      side: { state: 'unmeasured', reason: 'no browser installed' },
    });
    expect(lines.join('\n')).toContain('playwright install chromium');
  });

  it('names any other reason the browser did not start', async () => {
    // Arrange
    fake.launch.mockRejectedValue(new Error('missing libnss3\nmore'));

    // Act
    const { side } = await runApp();

    // Assert
    expect(side.reason).toBe('the browser did not start: missing libnss3');
  });

  it('refuses an input with a url that is not https, naming the field', async () => {
    // Arrange
    const input = { ...INPUT, serve: { url: 'http://site.example.com' } };

    // Act
    const code = await main(await inputArgs(input));

    // Assert
    expect(code).toBe(2);
    expect(lines.join('\n')).toMatch(/serve\.url/);
  });
});

describe('main --tags', () => {
  const COMMIT = 'c'.repeat(40);
  const page = `<body><meta name="app-version" content="1.19.0"/><meta name="app-commit" content="${COMMIT}"/>`;
  const answers = (answer: () => Response | Promise<Response>) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer()),
    );

  it('prints the version and the commit of the first page, asked for as an uncounted visit', async () => {
    // Arrange
    answers(() => new Response(page));

    // Act
    const code = await main(['--tags', `${SITE}/blog`]);

    // Assert
    expect(code).toBe(0);
    expect(JSON.parse(lines[0]!)).toEqual({ version: '1.19.0', commit: COMMIT });
    expect(vi.mocked(fetch).mock.calls[0]![0]).toBe(`${SITE}/?va-disable=1`);
    expect(fake.launch).not.toHaveBeenCalled();
  });

  it.each([
    [
      'an error page, whatever it states',
      () => new Response(page, { status: 404 }),
      'production answered 404',
    ],
    [
      'another site’s page',
      () =>
        Object.defineProperty(new Response(page), 'url', {
          value: 'https://login.example.org/',
        }),
      'production redirects to https://login.example.org',
    ],
    [
      'no answer',
      () =>
        Promise.reject(new TypeError('fetch failed', { cause: new Error('ENOTFOUND') })),
      'production did not answer: ENOTFOUND',
    ],
  ])('prints why it could not, and exits 1, for %s', async (_what, answer, reason) => {
    // Arrange
    answers(answer);

    // Act
    const code = await main(['--tags', SITE]);

    // Assert
    expect(code).toBe(1);
    expect(JSON.parse(lines[0]!)).toEqual({ reason });
  });
});

describe('main with a wrong command', () => {
  it.each([
    ['nothing to do', [], '--app is missing'],
    [
      'a source that is neither side',
      ['--app', 'a', '--source', 'staging', '--in', 'i', '--out', 'o'],
      '--source staging: production or local',
    ],
    [
      'a local side with no checkout',
      ['--app', 'a', '--source', 'local', '--in', 'i', '--out', 'o'],
      '--root is missing: local builds the app in a checkout',
    ],
    [
      'a production side given a checkout',
      ['--app', 'a', '--source', 'production', '--root', '.', '--in', 'i', '--out', 'o'],
      '--root is for local: production is not built here',
    ],
    [
      'tags of an address that is not https',
      ['--tags', 'http://site.example.com'],
      '--tags http://site.example.com: expected an https address',
    ],
    ['an unknown flag', ['--fast'], expect.stringContaining('--fast')],
  ])('exits 2 for %s', async (_what, args, message) => {
    // Arrange & Act
    const code = await main(args);

    // Assert
    expect(code).toBe(2);
    expect(lines[0]).toEqual(message);
  });
});

describe('pooled', () => {
  it('runs no more than its size at a time and keeps the order', async () => {
    // Arrange
    let running = 0;
    let most = 0;
    const work = async (ms: number) => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((done) => setTimeout(done, ms));
      running -= 1;
      return ms;
    };

    // Act
    const results = await pooled([9, 1, 5, 2], 2, work);

    // Assert
    expect(results).toEqual([9, 1, 5, 2]);
    expect(most).toBe(2);
  });
});
