import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONDITIONS, type Limits, type Load } from '@/lib/collect/layout-shift.ts';

import { alive, type FakeApp, fakeApp } from './fake-app.ts';

type Job = {
  url: string;
  viewport: 'mobile' | 'desktop';
  origin: string;
  host?: string;
  until?: number;
  limits?: { urlBase: number };
  clean?: boolean;
};

const fake = vi.hoisted(() => ({
  launch: vi.fn(),
  measureUrl: vi.fn(),
  close: vi.fn(async () => undefined),
}));
vi.mock('@gate/visual-diff/capture', () => ({ launchBrowser: fake.launch }));
vi.mock('../scripts/layout-shift/page.mjs', () => ({ measureUrl: fake.measureUrl }));

const { main } = await import('../scripts/layout-shift.mjs');

const PRODUCTION = 'https://site.example.com';
/** Short, so a limit is reached in milliseconds; the clean-up's is spent on SIGTERM. */
const LIMITS: Limits = { ...CONDITIONS, start: 5000, cleanUp: 300 };

let web: FakeApp;
let lines: string[];

/** Every URL reads `value`, unless `read` says otherwise. */
function readings(read: (job: Job) => Partial<Load> = () => ({ value: 0 })) {
  fake.measureUrl.mockImplementation(async (_browser: unknown, job: Job) => ({
    load: {
      url: job.url,
      viewport: job.viewport,
      ...(job.clean ? { paint: 900, largest: 'h1' } : read(job)),
    },
    delayed: {},
    placed: 0,
    blocked: [],
  }));
}

/** The loads that read the shift: the clean ones, for the largest paint, are the script's own case. */
const asked = () =>
  fake.measureUrl.mock.calls.map(([, job]) => job as Job).filter((job) => !job.clean);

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
  web = fakeApp();
  lines = [];
  vi.spyOn(console, 'log').mockImplementation((line) => void lines.push(line));
  fake.launch.mockResolvedValue({ close: fake.close });
  readings();
});
afterEach(() => {
  for (const pid of web.pids()) if (alive(pid)) process.kill(pid, 'SIGKILL');
  rmSync(web.root, { recursive: true, force: true });
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const SITEMAP = `<loc>${PRODUCTION}/</loc><loc>${PRODUCTION}/blog/a</loc>`;

/** The local command over the fake app; the exit code and the side it wrote. */
async function runLocal(
  serve: object,
  {
    modes = {},
    asked: production = [] as string[],
    rewrites = {} as Record<string, string>,
    limits = LIMITS,
  } = {},
) {
  const [file, out] = [path.join(web.root, 'in.json'), path.join(web.root, 'out.json')];
  writeFileSync(
    file,
    JSON.stringify({
      serve: { ...serve, env: web.env({ SITEMAP, ...modes }) },
      routes: { local: ['/', '/blog/[slug]', '/changelog'] },
      asked: production,
      rewrites,
    }),
  );
  const args = ['--app', web.app, '--source', 'local', '--root', web.root];
  const flags = ['--in', file, '--out', out, '--checked'];
  const code = await main([...args, ...flags], { limits });
  return { code, out, side: shiftsOf(JSON.parse(readFileSync(out, 'utf8'))) };
}

describe('main --source local', () => {
  it('builds and serves the app, asks it for its own sitemap’s URLs and production’s, and stops it', async () => {
    // Arrange
    readings(({ url }) => ({ value: url === '/blog/a' ? 0.1734 : 0 }));

    // Act
    const { code, side, out } = await runLocal(
      { url: PRODUCTION },
      { asked: ['/blog/b'] },
    );

    // Assert
    expect(code).toBe(0);
    expect(side.routes[1]).toEqual({
      state: 'asked',
      route: '/blog/[slug]',
      urls: [
        { state: 'measured', url: '/blog/a', mobile: 0.173, desktop: 0.173 },
        { state: 'measured', url: '/blog/b', mobile: 0, desktop: 0 },
      ],
    });
    expect(web.pids().filter(alive)).toEqual([]);
    expect(existsSync(`${out}.pgid`)).toBe(false);
  });

  it('serves the app under production’s name when it has one', async () => {
    // Arrange & Act
    await runLocal({ url: PRODUCTION });

    // Assert
    expect(web.hosts()).toEqual(['site.example.com']);
    expect(new Set(asked().map((job) => job.host))).toEqual(
      new Set(['site.example.com']),
    );
  });

  it('serves the app under its own name when it has no production', async () => {
    // Arrange & Act
    await runLocal({});

    // Assert
    const [host] = web.hosts();
    expect(host).toMatch(/^127\.0\.0\.1:\d+$/);
    expect(new Set(asked().map((job) => job.host))).toEqual(new Set([host]));
    expect(asked()[0]!.origin).toBe(`http://${host}`);
  });

  it('leaves a route under localSkip unmeasured with its reason, and never asks for it', async () => {
    // Arrange
    const localSkip = { '/changelog': 'built from fixture releases' };

    // Act
    const { side } = await runLocal({ url: PRODUCTION, localSkip });

    // Assert
    expect(side.routes).toContainEqual({
      state: 'asked',
      route: '/changelog',
      urls: [
        {
          state: 'unmeasured',
          url: '/changelog',
          reason: 'skipped: built from fixture releases',
        },
      ],
    });
    expect(asked().map((job) => job.url)).not.toContain('/changelog');
  });

  it('files an address under the route production said answers it, absent when nothing does here', async () => {
    // Arrange
    readings(({ url }) =>
      url === '/gone' ? { reason: 'answered 404', status: 404 } : { value: 0 },
    );
    const rewrites = { '/b': '/blog/[slug]', '/gone': '/blog/[slug]' };

    // Act
    const { side } = await runLocal(
      { url: PRODUCTION },
      { asked: ['/b', '/gone'], rewrites },
    );

    // Assert
    expect(side.routes[1]).toEqual({
      state: 'asked',
      route: '/blog/[slug]',
      urls: [
        { state: 'measured', url: '/blog/a', mobile: 0, desktop: 0 },
        { state: 'measured', url: '/b', mobile: 0, desktop: 0 },
        { state: 'absent', url: '/gone' },
      ],
    });
    expect(side.unmatched).toEqual([]);
  });

  it('skips a rewritten address by the route that answers it', async () => {
    // Arrange
    const localSkip = { '/blog/[slug]': 'built from fixture posts' };

    // Act
    const { side } = await runLocal(
      { url: PRODUCTION, localSkip },
      {
        modes: { SITEMAP: `<loc>${PRODUCTION}/b</loc>` },
        rewrites: { '/b': '/blog/[slug]' },
      },
    );

    // Assert
    expect(side.routes[1].urls).toContainEqual({
      state: 'unmeasured',
      url: '/b',
      reason: 'skipped: built from fixture posts',
    });
    expect(asked().map((job) => job.url)).not.toContain('/b');
  });

  it('leaves production’s address of a skipped route unmeasured, though its own sitemap lists others', async () => {
    // Arrange
    const localSkip = { '/blog/[slug]': 'built from fixture posts' };

    // Act
    const { side } = await runLocal(
      { url: PRODUCTION, localSkip },
      { asked: ['/blog/published'] },
    );

    // Assert
    const reason = 'skipped: built from fixture posts';
    expect(side.routes[1].urls).toEqual([
      { state: 'unmeasured', url: '/blog/a', reason },
      { state: 'unmeasured', url: '/blog/published', reason },
    ]);
    expect(asked().map((job) => job.url)).not.toContain('/blog/published');
  });

  it('builds nothing in a checkout whose app has an untracked .env file', async () => {
    // Arrange
    writeFileSync(path.join(web.root, web.app, '.env.local'), 'TOKEN=x');

    // Act
    const { code, side } = await runLocal({ url: PRODUCTION });

    // Assert
    expect({ code, side }).toEqual({
      code: 1,
      side: {
        state: 'unmeasured',
        reason: '.env.local in apps/web is not tracked, and Next would load it',
      },
    });
    expect(web.pids()).toEqual([]);
  });

  it('says a build failed, and starts no server', async () => {
    // Arrange & Act
    const { code, side } = await runLocal(
      { url: PRODUCTION },
      { modes: { FAKE_BUILD: 'fail' } },
    );

    // Assert
    expect({ code, side }).toEqual({
      code: 1,
      side: { state: 'unmeasured', reason: 'the build failed: exit code 1' },
    });
    expect(web.pids()).toEqual([]);
  });

  it('says a server that never takes connections timed out, and stops it', async () => {
    // Arrange
    const limits = { ...LIMITS, start: 300 };

    // Act
    const { side } = await runLocal(
      { url: PRODUCTION },
      { modes: { FAKE_NEXT: 'deaf' }, limits },
    );

    // Assert
    expect(side).toEqual({
      state: 'unmeasured',
      reason: 'the server did not start: timed out',
    });
    expect(web.pids().filter(alive)).toEqual([]);
  });

  it('ends within its limit when the server never answers', async () => {
    // Arrange
    const limits = { ...LIMITS, urlBase: 300 };
    const started = Date.now();

    // Act
    const { side } = await runLocal(
      { url: PRODUCTION },
      { modes: { FAKE_NEXT: 'silent' }, limits },
    );

    // Assert
    expect(side).toEqual({ state: 'unmeasured', reason: 'the sitemap timed out' });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(web.pids().filter(alive)).toEqual([]);
  });

  it('keeps the URLs measured by the app’s deadline, and the rest time out', async () => {
    // Arrange
    fake.measureUrl.mockImplementation(async (_browser: unknown, job: Job) => {
      // As a load does: one still open at the app's deadline ends there.
      if (job.url !== '/')
        await new Promise((done) => setTimeout(done, job.until! - Date.now()));
      const read = job.url === '/' ? { value: 0.02 } : { reason: 'timed out' };
      return { load: { ...job, ...read }, delayed: {}, placed: 0, blocked: [] };
    });

    // Act
    const { code, side } = await runLocal({}, { limits: { ...LIMITS, app: 4000 } });

    // Assert
    expect(code).toBe(0);
    expect(side.routes.slice(0, 2)).toEqual([
      {
        state: 'asked',
        route: '/',
        urls: [{ state: 'measured', url: '/', mobile: 0.02, desktop: 0.02 }],
      },
      {
        state: 'asked',
        route: '/blog/[slug]',
        urls: [{ state: 'unmeasured', url: '/blog/a', reason: 'timed out' }],
      },
    ]);
  });

  it('says a build that outlasts the app’s time timed out, and starts no server', async () => {
    // Arrange
    const limits = { ...LIMITS, app: 1000 };

    // Act
    const { side } = await runLocal({}, { modes: { FAKE_BUILD: 'hang' }, limits });

    // Assert
    expect(side).toEqual({ state: 'unmeasured', reason: 'the build timed out' });
    expect(web.pids()).toEqual([]);
  });

  it('gives every load the app’s deadline, counted from before the build', async () => {
    // Arrange
    const before = Date.now();

    // Act
    await runLocal({ url: PRODUCTION });

    // Assert
    const deadlines = asked().map((job) => job.until! - before);
    expect(Math.min(...deadlines)).toBeGreaterThanOrEqual(LIMITS.app);
    expect(Math.max(...deadlines)).toBeLessThan(LIMITS.app + 5000);
    expect(asked()[0]!.limits).toMatchObject({ urlBase: LIMITS.urlBase });
  });

  it('ends, and leaves no server, when the server ignores SIGTERM and the browser never closes', async () => {
    // Arrange
    fake.launch.mockResolvedValue({ close: () => new Promise(() => undefined) });
    const started = Date.now();

    // Act
    const { code } = await runLocal(
      { url: PRODUCTION },
      { modes: { FAKE_NEXT: 'stubborn' } },
    );

    // Assert
    expect(code).toBe(0);
    expect(web.pids().filter(alive)).toEqual([]);
    expect(Date.now() - started).toBeLessThan(15_000);
  });
});
