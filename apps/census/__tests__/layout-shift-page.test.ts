import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { measureUrl } from '../scripts/layout-shift/page.mjs';

// The conditions as they are, but short: what is under test is the order of things.
vi.mock('../lib/collect/layout-shift.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/collect/layout-shift.ts')>();
  return {
    ...real,
    CONDITIONS: {
      ...real.CONDITIONS,
      delay: 1,
      lateHtml: 1,
      htmlAfterFonts: 1,
      neverPaints: 60,
      quiet: 10,
      quietAfterImage: 10,
      step: 1,
    },
  };
});

const closing: (() => unknown)[] = [];
afterEach(() => closing.splice(0).forEach((close) => close()));

type Answer = { status?: number; headers?: Record<string, string>; body?: string };

/** A site that answers every path with a page, unless told otherwise. */
async function startSite(answers: Record<string, Answer> = {}) {
  const server = http.createServer((req, res) => {
    const {
      status = 200,
      headers = {},
      body = '<p>page</p>',
    } = answers[req.url!.split('?')[0]!] ?? {};
    res.writeHead(status, headers).end(body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  closing.push(() => server.close());
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** What the stand-in page draws: an image, and where the document says it is. */
interface Drawn {
  painted?: boolean;
  calls?: number;
  path?: string;
  height?: number;
  image?: { path: string; top: number; height?: string };
  asks?: { type: string; url: string };
}

/**
 * A browser with no engine. Its one page asks the proxy for the document and for
 * its image, as Chromium would, and reads 0.1 once a late image has arrived.
 */
function standIn(drawn: Drawn = {}) {
  const { painted = true, calls = 1, height = 844, image, asks } = drawn;
  const scrolls: number[] = [];
  const heard: Record<string, (request: object) => void> = {};
  const opened: string[] = [];
  let base = '';
  let scrollY = 0;
  let value = 0;
  let loading = false;
  let intercept: { where: (url: URL) => boolean; handle: (route: object) => unknown };

  const get = (path: string, dest: string) =>
    new Promise<number>((done, failed) => {
      http
        .get(
          `${base}${path}`,
          { headers: { 'sec-fetch-dest': dest }, agent: false },
          (res) => res.resume().on('end', () => done(res.statusCode!)),
        )
        .on('error', failed);
    });
  const requestOf = (type: string, url: string) => ({
    resourceType: () => type,
    url: () => url,
  });

  const inPage: Record<string, (arg: number) => unknown> = {
    readMeter: () => ({
      value,
      calls,
      painted,
      moved: value > 0 ? 'p.text' : undefined,
      lastShift: 0,
      now: 1e6,
      height,
      viewport: 844,
      scrollY,
      path: drawn.path ?? '/page',
    }),
    readImages: () => ({
      painted,
      view: { width: 390, height: 844, scrollY },
      images:
        image && loading
          ? [
              {
                url: `${base}${image.path}`,
                height: image.height ?? 'auto',
                ratio: 'auto',
                box: {
                  top: image.top - scrollY,
                  bottom: image.top - scrollY,
                  left: 0,
                  right: 9,
                },
              },
            ]
          : [],
    }),
    scrollPageTo: (top) => {
      scrollY = top;
      scrolls.push(top);
    },
  };

  const page = {
    on: (event: string, listener: (request: object) => void) => (heard[event] = listener),
    async goto(url: string) {
      base = new URL(url).origin;
      opened.push(url.slice(base.length));
      const status = await get(url.slice(base.length), 'document');
      if (status >= 400) throw new Error(`net::ERR_HTTP at ${url}\nmore`);
      if (asks && intercept.where(new URL(asks.url)))
        intercept.handle({
          request: () => requestOf(asks.type, asks.url),
          abort: () => {},
        });
      if (!image) return;
      loading = true;
      const request = requestOf('image', `${base}${image.path}`);
      heard.request!(request);
      void get(image.path, 'image').then(() => {
        loading = false;
        value = image.height ? 0 : 0.1;
        heard.requestfinished!(request);
      });
    },
    evaluate: async (inside: { name: string }, arg: number) => inPage[inside.name]!(arg),
  };
  const closed = vi.fn(async () => undefined);
  const browser = {
    newContext: async () => ({
      addInitScript: async () => undefined,
      route: async (where: never, handle: never) => (intercept = { where, handle }),
      newPage: async () => page,
      close: closed,
    }),
  };
  return { browser: browser as never, scrolls, opened, closed };
}

const job = { url: '/page', viewport: 'mobile' as const };

describe('measureUrl', () => {
  it('reads a page at rest, opted out of the analytics', async () => {
    // Arrange
    const origin = await startSite({
      '/page': { headers: { 'x-matched-path': '/[x]' } },
    });
    const { browser, opened, closed } = standIn();

    // Act
    const result = await measureUrl(browser, { ...job, origin });

    // Assert
    expect(result.load).toEqual({
      url: '/page',
      viewport: 'mobile',
      status: 200,
      matched: '/[x]',
      value: 0,
    });
    expect(opened).toEqual(['/page?va-disable=1']);
    expect(closed).toHaveBeenCalledOnce();
  });

  it('scrolls a tall page to its end', async () => {
    // Arrange
    const origin = await startSite();
    const { browser, scrolls } = standIn({ height: 2000 });

    // Act
    await measureUrl(browser, { ...job, origin });

    // Assert
    expect(scrolls).toEqual([844, 2000 - 844]);
  });

  it('releases a late image with its slot at the fixed height', async () => {
    // Arrange
    const origin = await startSite();
    const { browser, scrolls } = standIn({
      height: 2000,
      image: { path: '/late.png', top: 900 },
    });

    // Act
    const result = await measureUrl(browser, { ...job, origin });

    // Assert
    expect(scrolls[0]).toBe(700);
    expect(result).toMatchObject({
      load: { value: 0.1, moved: 'p.text' },
      placed: 1,
      delayed: { image: 1 },
    });
  });

  it('places no image whose space is kept', async () => {
    // Arrange
    const origin = await startSite();
    const { browser } = standIn({ image: { path: '/kept.png', top: 9, height: '9px' } });

    // Act
    const result = await measureUrl(browser, { ...job, origin });

    // Assert
    expect(result).toMatchObject({
      load: { value: 0 },
      placed: 0,
      delayed: { image: 1 },
    });
  });

  it.each([
    ['a missing page', { '/page': { status: 404 } }, 'answered 404', 404],
    [
      'the not-found page with a 200',
      { '/page': { body: 'NEXT_HTTP_ERROR_FALLBACK;404' } },
      'answered with the not-found page',
      404,
    ],
    [
      'a redirect out of the site',
      { '/page': { status: 307, headers: { location: 'https://in.example.com/' } } },
      'redirects to https://in.example.com/',
      307,
    ],
  ])('gives no figure to %s', async (_what, answers, reason, status) => {
    // Arrange
    const origin = await startSite(answers);
    const { browser } = standIn();

    // Act
    const { load } = await measureUrl(browser, { ...job, origin });

    // Assert
    expect(load).toEqual({ url: '/page', viewport: 'mobile', status, reason });
  });

  it.each([
    ['a page that never paints', { painted: false, calls: 0 }, 'never painted'],
    ['a page that moves on to another address', { path: '/en' }, 'redirects to /en'],
    [
      'a page whose font is on another host',
      { asks: { type: 'font', url: 'https://cdn.example.com/a.woff2' } },
      'needs font from cdn.example.com',
    ],
  ])('gives no figure to %s', async (_what, drawn, reason) => {
    // Arrange
    const origin = await startSite();
    const { browser } = standIn(drawn);

    // Act
    const { load } = await measureUrl(browser, { ...job, origin });

    // Assert
    expect(load).toMatchObject({ reason });
    expect(load).not.toHaveProperty('value');
  });

  it('says a site that is down did not answer', async () => {
    // Arrange
    const { browser } = standIn();

    // Act
    const { load } = await measureUrl(browser, { ...job, origin: 'http://127.0.0.1:1' });

    // Assert
    expect(load).toEqual({ url: '/page', viewport: 'mobile', reason: 'did not answer' });
  });

  it("stops when the app's time is over, and closes what it opened", async () => {
    // Arrange
    const origin = await startSite();
    const { browser, closed } = standIn();

    // Act
    const { load } = await measureUrl(browser, { ...job, origin, until: Date.now() });

    // Assert
    expect(load).toMatchObject({ reason: 'timed out' });
    expect(closed).toHaveBeenCalledOnce();
  });

  it('names a browser failure without the address of the proxy', async () => {
    // Arrange
    const origin = await startSite();
    const { browser } = standIn();
    const page = await (
      browser as {
        newContext: () => Promise<{ newPage: () => Promise<{ goto: unknown }> }>;
      }
    )
      .newContext()
      .then((context) => context.newPage());
    const open = page.goto as (url: string) => Promise<void>;
    page.goto = async (url: string) => {
      await open(url);
      throw new Error(`page.goto: net::ERR_FAILED at ${url}\nCall log:`);
    };

    // Act
    const { load } = await measureUrl(browser, { ...job, origin });

    // Assert
    expect(load).toMatchObject({ reason: 'did not load: page.goto: net::ERR_FAILED' });
  });
});
