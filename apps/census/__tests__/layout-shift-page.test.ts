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
      urlBase: 1000,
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

type Answer = {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
  after?: number;
};

/** A site that answers every path with a page, unless told otherwise. */
async function startSite(answers: Record<string, Answer> = {}) {
  const server = http.createServer((req, res) => {
    const {
      status = 200,
      headers = {},
      body = '<p>page</p>',
      after = 0,
    } = answers[req.url!.split('?')[0]!] ?? {};
    setTimeout(() => res.writeHead(status, headers).end(body), after);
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
  /** A fetch the page shifts for once it has its answer. */
  data?: string;
  /** The page never reads that answer, so the browser never says it is over. */
  unread?: boolean;
  /** Milliseconds the browser takes to open its page. */
  opens?: number;
  asks?: { type: string; url: string };
  /** What the page's largest paint reads as. */
  paint?: { value: number; largest?: string };
}

/**
 * A browser with no engine. Its one page asks the proxy for the document and for
 * its image, as Chromium would, and reads 0.1 once a late image has arrived.
 */
function standIn(drawn: Drawn = {}) {
  const { painted = true, calls = 1, height = 844, image, asks, data } = drawn;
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
      paint: drawn.paint,
    }),
    readImages: () => ({
      painted,
      view: { width: 390, height: 844, scrollY },
      images:
        image && loading
          ? [
              {
                url: `${base}${image.path}`,
                width: 'auto',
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
      if (data) {
        const request = requestOf('fetch', `${base}${data}`);
        heard.request!(request);
        void get(data, 'empty').then(
          () => {
            value = 0.2;
            if (!drawn.unread) heard.requestfinished!(request);
          },
          // A request the proxy still holds is cut when the load is over.
          () => undefined,
        );
      }
      if (!image) return;
      loading = true;
      const request = requestOf('image', `${base}${image.path}`);
      heard.request!(request);
      void get(image.path.split('#')[0]!, 'image').then(
        () => {
          loading = false;
          value = image.height ? 0 : 0.1;
          heard.requestfinished!(request);
          // A request the proxy still holds is cut when the load is over.
        },
        () => undefined,
      );
    },
    evaluate: async (inside: { name: string }, arg: number) => inPage[inside.name]!(arg),
  };
  const closed = vi.fn(async () => undefined);
  const newContext = vi.fn(async (_options: object) => {
    return {
      addInitScript: async () => undefined,
      route: async (where: never, handle: never) => (intercept = { where, handle }),
      newPage: async () => {
        await new Promise((done) => setTimeout(done, drawn.opens ?? 0));
        return page;
      },
      close: closed,
    };
  });
  return { browser: { newContext } as never, newContext, page, scrolls, opened, closed };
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

  it('places a late image whose address has a fragment, which no server sees', async () => {
    // Arrange
    const origin = await startSite();
    const { browser } = standIn({ height: 2000, image: { path: '/a.svg#b', top: 900 } });

    // Act
    const result = await measureUrl(browser, { ...job, origin });

    // Assert
    expect(result).toMatchObject({ load: { value: 0.1 }, placed: 1 });
  });

  it('waits for a request the page is still owed', async () => {
    // Arrange
    const origin = await startSite({ '/data': { after: 200 } });
    const { browser } = standIn({ data: '/data' });

    // Act
    const { load } = await measureUrl(browser, { ...job, origin });

    // Assert
    expect(load).toMatchObject({ value: 0.2 });
  });

  it('comes to rest once an answer the page never reads has been sent whole', async () => {
    // Arrange
    const origin = await startSite({ '/data': { after: 200 } });
    const { browser } = standIn({ data: '/data', unread: true });

    // Act
    const { load } = await measureUrl(browser, { ...job, origin });

    // Assert
    expect(load).toMatchObject({ value: 0.2 });
  });

  it('gives no figure when what the page is drawn with was refused', async () => {
    // Arrange
    const origin = await startSite({ '/data': { status: 503 } });
    const { browser } = standIn({ data: '/data' });

    // Act
    const { load } = await measureUrl(browser, { ...job, origin });

    // Assert
    expect(load).toMatchObject({ reason: 'did not finish /data (answered 503)' });
    expect(load).not.toHaveProperty('value');
  });

  it('gives no figure when a late image was never released', async () => {
    // Arrange
    const origin = await startSite();
    const { browser } = standIn({ image: { path: '/lost.png', top: 99_999 } });

    // Act
    const { load } = await measureUrl(browser, { ...job, origin });

    // Assert
    expect(load).toMatchObject({ reason: 'never released /lost.png' });
  });

  it('gives a tall page more time than a short one', async () => {
    // Arrange
    const origin = await startSite();
    const { browser } = standIn({ height: 844 * 15 });
    const started = Date.now();

    // Act
    const { load } = await measureUrl(browser, { ...job, origin });

    // Assert
    expect(Date.now() - started).toBeGreaterThan(1000);
    expect(load).toMatchObject({ value: 0 });
  });

  it('keeps no cache between loads: a context of its own, and no service worker', async () => {
    // Arrange
    const origin = await startSite();
    const { browser, newContext } = standIn();

    // Act
    await measureUrl(browser, { ...job, origin });

    // Assert
    expect(newContext).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        serviceWorkers: 'block',
        viewport: { width: 390, height: 844 },
      }),
    );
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
    // The time is over before the page is even open: the process must outlive that.
    const { browser, closed } = standIn({ opens: 50 });

    // Act
    const { load } = await measureUrl(browser, { ...job, origin, until: Date.now() });

    // Assert
    expect(load).toMatchObject({ reason: 'timed out' });
    expect(closed).toHaveBeenCalledOnce();
  });

  it.each([
    ['a server that never answers the page', '/page'],
    ['a response it holds and never lets go', '/data'],
  ])('ends "timed out" within the limit it is given for %s', async (_what, never) => {
    // Arrange
    const origin = await startSite({ [never]: { after: 60_000 } });
    const { browser } = standIn({ data: '/data' });
    const limits = { urlBase: 150, urlMost: 300 };
    const started = Date.now();

    // Act
    const { load } = await measureUrl(browser, { ...job, origin, limits });

    // Assert
    expect(load).toMatchObject({ reason: 'timed out' });
    expect(Date.now() - started).toBeLessThan(900);
  });

  it('names a browser failure without the address of the proxy', async () => {
    // Arrange
    const origin = await startSite();
    const { browser, page } = standIn();
    const open = page.goto;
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

describe('measureUrl, clean', () => {
  it('reads the largest paint of a page at rest, with nothing held and no scroll', async () => {
    // Arrange
    const origin = await startSite({ '/late.png': { after: 5 } });
    const { browser, scrolls } = standIn({
      paint: { value: 812.5, largest: 'img.hero' },
      image: { path: '/late.png', top: 2000 },
      height: 3000,
    });

    // Act
    const { load, placed } = await measureUrl(browser, { ...job, origin, clean: true });

    // Assert
    expect(load).toEqual({
      url: '/page',
      viewport: 'mobile',
      status: 200,
      paint: 812.5,
      largest: 'img.hero',
    });
    expect([scrolls, placed]).toEqual([[], 0]);
  });

  it('names no element when the largest has no selector', async () => {
    // Arrange
    const origin = await startSite();
    const { browser } = standIn({ paint: { value: 40 } });

    // Act
    const { load } = await measureUrl(browser, { ...job, origin, clean: true });

    // Assert
    expect(load).toMatchObject({ paint: 40 });
    expect(load).not.toHaveProperty('largest');
  });

  it('gives no figure to a page that named no largest paint', async () => {
    // Arrange
    const origin = await startSite();
    const { browser } = standIn();

    // Act
    const { load } = await measureUrl(browser, { ...job, origin, clean: true });

    // Assert
    expect(load).toMatchObject({ reason: 'never painted' });
  });

  it('gives no figure to a page that ends on another address', async () => {
    // Arrange
    const origin = await startSite();
    const { browser } = standIn({ paint: { value: 40 }, path: '/elsewhere' });

    // Act
    const { load } = await measureUrl(browser, { ...job, origin, clean: true });

    // Assert
    expect(load).toMatchObject({ reason: 'redirects to /elsewhere' });
  });
});
