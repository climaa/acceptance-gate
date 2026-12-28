import http, { type IncomingHttpHeaders, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  closeProxies,
  openProxies,
  redirectTarget,
  startProxy,
} from '../scripts/layout-shift/proxy.mjs';

const HOST = 'site.example.com';
const SHELL = '<main></main><script id="_R_"></script>';
const LATE = '<div hidden id="S:0"></div>';

const opened: { close: () => unknown }[] = [];
afterEach(() => opened.splice(0).forEach((server) => server.close()));

/** A site on the loopback, and the headers each of its requests came with. */
async function startSite(answer: RequestListener) {
  const asked: { url: string; headers: IncomingHttpHeaders }[] = [];
  const server = http.createServer((req, res) => {
    asked.push({ url: req.url!, headers: req.headers });
    answer(req, res);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  opened.push(server);
  return { asked, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

/** A release whose every kind is let go by the test. */
function heldRelease() {
  const held: Record<string, () => void> = {};
  const hold = (kind: string) =>
    vi.fn(() => new Promise<void>((done) => (held[kind] = done)));
  return {
    release: {
      html: hold('html'),
      image: hold('image'),
      font: hold('font'),
      data: hold('data'),
      style: hold('style'),
    },
    letGo: (kind: string) => held[kind]!(),
  };
}

async function openProxy(answer: RequestListener) {
  const site = await startSite(answer);
  const { release, letGo } = heldRelease();
  const proxy = await startProxy({ origin: site.origin, host: HOST, release });
  opened.push(proxy);
  return { site, release, letGo, proxy };
}

/** One request, with fetch's own redirect handling and connection out of the way. */
function ask(url: string, headers: Record<string, string> = {}) {
  const chunks: string[] = [];
  let arrived: () => void;
  const first = new Promise<void>((done) => (arrived = done));
  const whole = new Promise<http.IncomingMessage>((done, failed) => {
    http
      .get(url, { headers, agent: false }, (res) => {
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          chunks.push(chunk);
          arrived();
        });
        res.on('end', () => done(res));
        res.on('error', failed);
      })
      .on('error', failed);
  });
  return { first, whole, text: () => chunks.join('') };
}
const asked = (dest: string) => ({ 'sec-fetch-dest': dest });

describe('startProxy', () => {
  it.each([
    ['image', 'image'],
    ['font', 'font'],
    ['empty', 'data'],
  ])('holds a response for %s until it is released', async (dest, kind) => {
    // Arrange
    const { proxy, release, letGo } = await openProxy((_req, res) => res.end('bytes'));

    // Act
    const answer = ask(`${proxy.base}/late`, asked(dest));
    await vi.waitFor(() =>
      expect(release[kind as keyof typeof release]).toHaveBeenCalledWith('/late'),
    );
    const before = answer.text();
    letGo(kind);
    await answer.whole;

    // Assert
    expect([before, answer.text()]).toEqual(['', 'bytes']);
    expect(proxy.seen.delayed).toEqual({ [kind]: 1 });
  });

  it('passes a script on at once', async () => {
    // Arrange
    const { proxy } = await openProxy((_req, res) => res.end('go()'));

    // Act
    const answer = ask(`${proxy.base}/app.js`, asked('script'));
    await answer.whole;

    // Assert
    expect(answer.text()).toBe('go()');
    expect(proxy.seen.delayed).toEqual({});
  });

  describe('given files to keep', () => {
    const IMMUTABLE = 'public,max-age=31536000,immutable';

    /** The same address asked for in two loads that share what is kept. */
    async function askTwice(answer: RequestListener, dest: string) {
      const site = await startSite(answer);
      const kept = new Map<string, object>();
      const read = [];
      for (let load = 0; load < 2; load += 1) {
        const { release, letGo } = heldRelease();
        const proxy = await startProxy({
          origin: site.origin,
          host: HOST,
          release,
          kept,
        });
        opened.push(proxy);
        const got = ask(`${proxy.base}/f`, asked(dest));
        if (dest === 'font') {
          await vi.waitFor(() => expect(release.font).toHaveBeenCalledWith('/f'));
          expect(got.text()).toBe('');
          letGo('font');
        }
        const { headers } = await got.whole;
        read.push({
          text: got.text(),
          cache: headers['cache-control'],
          delayed: proxy.seen.delayed,
        });
      }
      return { site, read };
    }

    it.each(['font', 'script'])(
      'asks the site once for an immutable %s, and the page still waits for it',
      async (dest) => {
        // Arrange
        const answer: RequestListener = (_req, res) =>
          res.writeHead(200, { 'cache-control': IMMUTABLE }).end('bytes');

        // Act
        const { site, read } = await askTwice(answer, dest);

        // Assert
        expect(site.asked).toHaveLength(1);
        const each = {
          text: 'bytes',
          cache: 'no-store',
          delayed: dest === 'font' ? { font: 1 } : {},
        };
        expect(read).toEqual([each, each]);
      },
    );

    it.each<[string, number, string]>([
      ['a file that may change', 200, 'public, max-age=0, must-revalidate'],
      ['an error, whatever its headers', 500, IMMUTABLE],
    ])('asks again for %s', async (_what, status, cache) => {
      // Arrange
      const answer: RequestListener = (_req, res) =>
        res.writeHead(status, { 'cache-control': cache }).end('bytes');

      // Act
      const { site } = await askTwice(answer, 'script');

      // Assert
      expect(site.asked).toHaveLength(2);
    });
  });

  it.each([
    ['with no word on how it is sent', {}],
    // The console's in production, 21 Dec 2026: prerendered, and still in two parts.
    ['marked as prerendered, with no etag', { 'x-nextjs-prerender': '1' }],
  ])('sends the shell of a page %s, and the rest later', async (_what, headers) => {
    // Arrange
    const { proxy, release, letGo } = await openProxy((_req, res) =>
      res.writeHead(200, headers).end(`${SHELL}${LATE}`),
    );

    // Act
    const answer = ask(`${proxy.base}/`, asked('document'));
    await answer.first;
    await vi.waitFor(() => expect(release.html).toHaveBeenCalled());
    const before = answer.text();
    letGo('html');
    await answer.whole;

    // Assert
    expect([before, answer.text()]).toEqual([SHELL, `${SHELL}${LATE}`]);
    expect(proxy.seen.delayed).toEqual({ html: 1 });
  });

  it('sends whole a page its server sends whole', async () => {
    // Arrange
    const { proxy, release } = await openProxy((_req, res) =>
      res
        .writeHead(200, { 'x-nextjs-prerender': '1', etag: '"1"' })
        .end(`${SHELL}${LATE}`),
    );

    // Act
    const answer = ask(`${proxy.base}/`, asked('document'));
    await answer.whole;

    // Assert
    expect(answer.text()).toBe(`${SHELL}${LATE}`);
    expect(release.html).not.toHaveBeenCalled();
  });

  it("asks by the site's own name, for nothing compressed and nothing cached", async () => {
    // Arrange
    const { proxy, site } = await openProxy((_req, res) => res.end());

    // Act
    await ask(`${proxy.base}/a?b=c:d`, {
      'accept-encoding': 'br',
      'if-none-match': '"1"',
      referer: `${proxy.base}/from`,
    }).whole;

    // Assert
    expect(site.asked[0]!.url).toBe('/a?b=c:d');
    expect(site.asked[0]!.headers).toMatchObject({
      host: HOST,
      'accept-encoding': 'identity',
      referer: `https://${HOST}/from`,
    });
    expect(site.asked[0]!.headers).not.toHaveProperty('if-none-match');
  });

  it('never lets an answer be cached', async () => {
    // Arrange
    const { proxy } = await openProxy((_req, res) =>
      res.writeHead(200, { 'cache-control': 'max-age=9', etag: '"1"' }).end('x'),
    );

    // Act
    const { headers } = await ask(`${proxy.base}/a.js`).whole;

    // Assert
    expect(headers['cache-control']).toBe('no-store');
    expect(headers).not.toHaveProperty('etag');
  });

  it('says when an answer has been sent whole, and not while another is owed', async () => {
    // Arrange
    const { proxy, letGo, release } = await openProxy((_req, res) => res.end('x'));
    const since = Date.now();
    const calls = (times: number) =>
      vi.waitFor(() => expect(release.data).toHaveBeenCalledTimes(times));

    // Act
    const first = ask(`${proxy.base}/d`, asked('empty'));
    await calls(1);
    const held = proxy.sentAt('/d', since);
    letGo('data');
    await first.whole;
    await vi.waitFor(() => expect(proxy.sentAt('/d', since)).toBeDefined());
    const sent = proxy.sentAt('/d', since)!;
    const second = ask(`${proxy.base}/d`, asked('empty'));
    await calls(2);
    const heldAgain = proxy.sentAt('/d', since);
    letGo('data');
    await second.whole;

    // Assert
    expect(sent).toBeGreaterThanOrEqual(since);
    expect([held, heldAgain]).toEqual([undefined, undefined]);
    expect(proxy.sentAt('/d', Date.now() + 1000)).toBeUndefined();
  });

  it('never says so of an answer that was cut', async () => {
    // Arrange
    const { proxy } = await openProxy((req) => req.socket.destroy());

    // Act
    await ask(`${proxy.base}/d`, asked('empty')).whole.catch(() => undefined);
    await vi.waitFor(() => expect(proxy.seen.failed).toHaveLength(1));

    // Assert
    expect(proxy.sentAt('/d', 0)).toBeUndefined();
  });

  it("refuses Vercel's own paths without asking the site", async () => {
    // Arrange
    const { proxy, site } = await openProxy((_req, res) => res.end());

    // Act
    const { statusCode } = await ask(`${proxy.base}/_vercel/insights/view`).whole;

    // Assert
    expect(statusCode).toBe(404);
    expect(site.asked).toEqual([]);
  });

  it('keeps a redirect inside the proxy, and records the document', async () => {
    // Arrange
    const { proxy } = await openProxy((_req, res) =>
      res.writeHead(307, { location: `https://${HOST}/en` }).end(),
    );

    // Act
    const { headers } = await ask(`${proxy.base}/`, asked('document')).whole;

    // Assert
    expect(headers.location).toBe('/en');
    expect(proxy.seen).toMatchObject({
      document: { status: 307, location: '/en', notFound: false, compressed: false },
    });
  });

  it('knows the not-found page whatever its status', async () => {
    // Arrange
    const { proxy } = await openProxy((_req, res) =>
      res.end('<script>"NEXT_HTTP_ERROR_FALLBACK;404"</script>'),
    );

    // Act
    await ask(`${proxy.base}/gone`, asked('document')).whole;

    // Assert
    expect(proxy.seen.document).toMatchObject({ status: 200, notFound: true });
  });

  it('streams an event stream, which never ends', async () => {
    // Arrange
    const { proxy, letGo, release } = await openProxy((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' }).write('data: 1\n\n');
    });

    // Act
    const answer = ask(`${proxy.base}/events`, asked('empty'));
    answer.whole.catch(() => undefined);
    await vi.waitFor(() => expect(release.data).toHaveBeenCalled());
    letGo('data');
    await answer.first;

    // Assert
    expect(answer.text()).toBe('data: 1\n\n');
  });

  it.each(['image', 'font', 'empty', 'style', 'script'])(
    'names a lost %s: the page was not drawn as it is',
    async (dest) => {
      // Arrange
      const { proxy } = await openProxy((req) => req.socket.destroy());

      // Act
      await ask(`${proxy.base}/late`, asked(dest)).whole.catch(() => undefined);

      // Assert
      expect(proxy.seen.failed).toEqual([expect.stringMatching(/^\/late \(/)]);
    },
  );

  it('names a response that broke off half way', async () => {
    // Arrange
    const { proxy } = await openProxy((req, res) => {
      res.writeHead(200, { 'content-length': '9' }).write('half');
      setTimeout(() => req.socket.destroy(), 20);
    });

    // Act
    await ask(`${proxy.base}/late`, asked('image')).whole.catch(() => undefined);

    // Assert
    expect(proxy.seen.failed).toEqual([expect.stringMatching(/^\/late \(/)]);
  });

  it.each([
    [503, ['/a.js (answered 503)']],
    [429, ['/a.js (answered 429)']],
    [404, []],
  ])('takes a %d for a refusal or for the site as it is', async (status, expected) => {
    // Arrange
    const { proxy } = await openProxy((_req, res) => res.writeHead(status).end());

    // Act
    const { statusCode } = await ask(`${proxy.base}/a.js`, asked('script')).whole;

    // Assert
    expect(statusCode).toBe(status);
    expect(proxy.seen.failed).toEqual(expected);
  });

  it.each([
    ['image', [{ type: 'image', url: 'https://cdn.example.com/a' }]],
    ['document', []],
  ])('never sends the browser to another host for %s', async (dest, blocked) => {
    // Arrange
    const { proxy } = await openProxy((_req, res) =>
      res.writeHead(302, { location: '//cdn.example.com/a' }).end(),
    );

    // Act
    const { headers, statusCode } = await ask(`${proxy.base}/a`, asked(dest)).whole;

    // Assert
    expect([statusCode, headers.location]).toEqual([404, undefined]);
    expect(proxy.seen.blocked).toEqual(blocked);
  });

  it('takes the route of no redirect and of no error', async () => {
    // Arrange
    const { proxy } = await openProxy((req, res) => {
      const moved = req.url === '/old';
      res
        .writeHead(moved ? 307 : 200, {
          'x-matched-path': '/new',
          ...(moved ? { location: '/new' } : {}),
        })
        .end();
    });

    // Act
    await ask(`${proxy.base}/old`, asked('document')).whole;
    await ask(`${proxy.base}/new`, asked('document')).whole;

    // Assert
    expect(proxy.seen.document).toMatchObject({ status: 200 });
    expect(proxy.seen.matched).toBeUndefined();
  });

  it('lets go of a request nobody answers when it closes', async () => {
    // Arrange
    let hungUp = false;
    const { proxy, site } = await openProxy((req) => {
      req.socket.on('close', () => (hungUp = true));
    });
    const answer = ask(`${proxy.base}/silent`);
    answer.whole.catch(() => undefined);
    await vi.waitFor(() => expect(site.asked).toHaveLength(1));

    // Act
    proxy.close();

    // Assert
    await vi.waitFor(() => expect(hungUp).toBe(true));
  });

  it('asks an origin by its own name when it is given no other', async () => {
    // Arrange
    const site = await startSite((_req, res) => res.end());
    const proxy = await startProxy({
      origin: site.origin,
      release: heldRelease().release,
    });
    opened.push(proxy);

    // Act
    await ask(`${proxy.base}/`).whole;

    // Assert
    expect(site.asked[0]!.headers.host).toBe(new URL(site.origin).host);
  });

  it('gives a server with no other name its own origin as the referer', async () => {
    // Arrange
    const site = await startSite((_req, res) => res.end());
    const proxy = await startProxy({
      origin: site.origin,
      release: heldRelease().release,
    });
    opened.push(proxy);

    // Act
    await ask(`${proxy.base}/`, { referer: `${proxy.base}/from` }).whole;

    // Assert
    expect(site.asked[0]!.headers.referer).toBe(`${site.origin}/from`);
  });

  it('closes every proxy still open, once', async () => {
    // Arrange
    const site = await startSite((_req, res) => res.end());
    const open = async () =>
      startProxy({ origin: site.origin, release: heldRelease().release });
    await Promise.all([open(), open()]);

    // Act
    closeProxies();
    closeProxies();

    // Assert
    expect(openProxies()).toBe(0);
  });
});

describe('redirectTarget', () => {
  const HOSTS = [HOST, '127.0.0.1:4101'];

  it.each([
    [`https://${HOST}/en?a=b`, '/en?a=b'],
    ['http://127.0.0.1:4101/en', '/en'],
    [`https://${HOST}`, '/'],
    ['/en', '/en'],
    ['b', '/docs/b'],
    ['//login.example.com/in', 'https://login.example.com/in'],
    ['https://login.example.com/in', 'https://login.example.com/in'],
    [`https://${HOST}.evil.example/`, `https://${HOST}.evil.example/`],
  ])('turns %s into %s', (location, expected) => {
    // Arrange & Act
    const target = redirectTarget(location, '/docs/a', HOSTS);

    // Assert
    expect(target).toBe(expected);
  });
});
