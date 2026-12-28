// One load's proxy: it stands between the browser and one origin, on the loopback
// only, and holds each response for as long as its release says. The browser is never
// let to cache: a cached image or font reads as a false 0. A caller may have the proxy
// keep the files whose address names their bytes; the page still waits for each.
import http from 'node:http';
import https from 'node:https';

import { LOOPBACK_HOST } from '@gate/visual-diff/static-server';

import { cutAt, isStreamed } from '../../lib/collect/layout-shift.ts';

const CLIENTS = { 'http:': http, 'https:': https };
const AGENTS = {
  'http:': new http.Agent({ keepAlive: true, maxSockets: 64 }),
  'https:': new https.Agent({ keepAlive: true, maxSockets: 64 }),
};

/** What would bring back an answer from a cache, or tie it to this connection. */
const NOT_SENT = ['if-none-match', 'if-modified-since', 'connection'];
const NOT_RETURNED = [
  'age',
  'connection',
  'content-length',
  'etag',
  'expires',
  'keep-alive',
  'last-modified',
  'strict-transport-security',
  'transfer-encoding',
];

/** An answer whose address names its bytes, so that asking for it again says nothing new. */
const isImmutable = (req, answer) =>
  req.method === 'GET' &&
  answer.statusCode === 200 &&
  req.headers.range === undefined &&
  /\bimmutable\b/.test(answer.headers['cache-control'] ?? '');

const without = (headers, names) =>
  Object.fromEntries(Object.entries(headers).filter(([name]) => !names.includes(name)));

/** The fetch destination each kind of response is released by. */
const KIND = {
  document: 'html',
  image: 'image',
  font: 'font',
  empty: 'data',
  style: 'style',
};
const kindOf = (req) => KIND[req.headers['sec-fetch-dest']];

/** What a page is drawn with, by fetch destination: the browser's name for its type. */
const DRAWN_WITH = {
  image: 'image',
  font: 'font',
  empty: 'fetch',
  style: 'stylesheet',
  script: 'script',
};
const typeOf = (req) => DRAWN_WITH[req.headers['sec-fetch-dest']];

/** An answer that says "not now", so what the page would have done with it is not known. */
const isRefusal = (status) => status >= 500 || status === 429 || status === 408;

const NOT_FOUND_PAGE = 'NEXT_HTTP_ERROR_FALLBACK;404';

/**
 * Where a redirect from `url` leads: a path when it stays on one of the site's own
 * `hosts`, so that it stays inside the proxy, and a whole address when it leaves.
 */
export function redirectTarget(location, url, hosts) {
  const target = new URL(location, new URL(url, `https://${hosts[0]}`));
  return hosts.includes(target.host)
    ? `${target.pathname}${target.search}${target.hash}`
    : target.href;
}

/** The headers as the site would get them from a reader: its own host, nothing compressed. */
function sentHeaders(headers, { host, base, origin }) {
  const sent = { ...without(headers, NOT_SENT), host, 'accept-encoding': 'identity' };
  for (const name of ['origin', 'referer'])
    if (sent[name]) sent[name] = sent[name].replace(base, origin);
  return sent;
}

function bodyOf(answer) {
  return new Promise((done, failed) => {
    const chunks = [];
    answer.on('data', (chunk) => chunks.push(chunk));
    answer.on('end', () => done(Buffer.concat(chunks)));
    answer.on('error', failed);
  });
}

/** The shell, then what the server streams after it, late. A page sent whole goes whole. */
async function sendDocument(res, answer, body, release) {
  const cut = isStreamed(answer.headers) ? cutAt(body) : -1;
  if (cut === -1) {
    res.end(body);
    return false;
  }
  res.write(body.subarray(0, cut));
  await release.html();
  res.end(body.subarray(cut));
  return true;
}

/**
 * Which addresses are being answered, and when each was last answered whole. The
 * browser reports no end for a fetch whose body the page never reads, as Next leaves
 * some prefetches, so only the side that sends it knows that nothing more will come.
 */
function followAnswers() {
  const open = new Map();
  const sent = new Map();
  return {
    begin(url, res) {
      open.set(url, (open.get(url) ?? 0) + 1);
      res.on('close', () => {
        open.set(url, open.get(url) - 1);
        if (res.writableFinished) sent.set(url, Date.now());
      });
    },
    /** When a request made at `since` had its whole answer; undefined while it is owed. */
    sentAt(url, since) {
      const at = sent.get(url);
      return open.get(url) === 0 && at >= since ? at : undefined;
    },
  };
}

/**
 * @param {{ origin: string, host?: string, release: object, kept?: Map<string, object> }} options `origin` is
 *   the server asked, `host` the name it is asked by: production's, on both sides;
 *   `kept`, the immutable files answered so far, shared between the loads of a run.
 * @returns the proxy's own address, what it has `seen`, `sentAt`, and `close`.
 */
export async function startProxy({ origin, host = new URL(origin).host, release, kept }) {
  const upstream = new URL(origin);
  /** `delayed` counts responses by kind; `failed` names those that never came as they should. */
  const seen = {
    document: undefined,
    matched: undefined,
    delayed: {},
    failed: [],
    blocked: [],
  };
  const hosts = [host, upstream.host];
  // The site as its readers know it: production's, or the server's own when it has none.
  const site = host === upstream.host ? upstream.origin : `https://${host}`;
  const asking = new Set();
  const answers = followAnswers();
  let base;

  const count = (kind) => {
    seen.delayed[kind] = (seen.delayed[kind] ?? 0) + 1;
  };

  const fail = (req, why) => {
    if (typeOf(req)) seen.failed.push(`${req.url} (${why})`);
  };

  async function passDocument(answer, headers, res) {
    const body = await bodyOf(answer);
    const redirected = seen.document?.location !== undefined;
    seen.document = {
      status: answer.statusCode,
      location: headers.location,
      notFound: body.includes(NOT_FOUND_PAGE),
      compressed: answer.headers['content-encoding'] !== undefined,
    };
    // Only a page says which route it is: an error names its own, a redirect the next one's.
    seen.matched =
      answer.statusCode === 200 && !redirected
        ? answer.headers['x-matched-path']
        : undefined;
    if (headers.location && !headers.location.startsWith('/')) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(answer.statusCode, headers);
    if (await sendDocument(res, answer, body, release)) count('html');
  }

  async function passOn(answer, req, res) {
    const headers = {
      ...without(answer.headers, NOT_RETURNED),
      'cache-control': 'no-store',
    };
    const kind = kindOf(req);
    if (headers.location)
      headers.location = redirectTarget(headers.location, req.url, hosts);
    if (kind === 'html') return passDocument(answer, headers, res);
    // The browser would follow it past the block on other hosts.
    if (headers.location && !headers.location.startsWith('/')) {
      answer.resume();
      seen.blocked.push({ type: typeOf(req) ?? 'other', url: headers.location });
      return res.writeHead(404).end();
    }
    if (isRefusal(answer.statusCode)) fail(req, `answered ${answer.statusCode}`);
    const streams = String(headers['content-type']).startsWith('text/event-stream');
    const body = streams ? undefined : await bodyOf(answer);
    if (!streams && isImmutable(req, answer))
      kept?.set(req.url, { status: answer.statusCode, headers, body });
    if (streams) {
      await held(kind, req.url);
      res.writeHead(answer.statusCode, headers);
      return answer.pipe(res);
    }
    return send({ status: answer.statusCode, headers, body }, req, res);
  }

  /** Waits for its kind's release, and counts what was made late. */
  async function held(kind, url) {
    if (kind !== undefined) {
      await release[kind](url);
      if (kind !== 'style') count(kind);
    }
  }

  async function send({ status, headers, body }, req, res) {
    await held(kindOf(req), req.url);
    res.writeHead(status, headers);
    res.end(body);
  }

  const server = http.createServer((req, res) => {
    answers.begin(req.url, res);
    if (req.url.startsWith('/_vercel/')) {
      res.writeHead(404).end();
      return;
    }
    const lost = (cause) => {
      fail(req, cause.message);
      res.destroy();
    };
    const again = req.method === 'GET' ? kept?.get(req.url) : undefined;
    if (again) {
      send(again, req, res).catch(lost);
      return;
    }
    const asked = CLIENTS[upstream.protocol].request(
      {
        hostname: upstream.hostname,
        port: upstream.port || undefined,
        servername: upstream.hostname,
        path: req.url,
        method: req.method,
        headers: sentHeaders(req.headers, { host, base, origin: site }),
        agent: AGENTS[upstream.protocol],
      },
      (answer) => passOn(answer, req, res).catch(lost),
    );
    asking.add(asked);
    asked.on('close', () => asking.delete(asked));
    asked.on('error', lost);
    req.pipe(asked);
  });

  await new Promise((done, failed) => {
    server.once('error', failed);
    server.listen(0, LOOPBACK_HOST, done);
  });
  base = `http://${LOOPBACK_HOST}:${server.address().port}`;
  const proxy = {
    base,
    seen,
    sentAt: answers.sentAt,
    close() {
      open.delete(proxy);
      // An event stream, or a request nobody answers, would keep the process alive.
      for (const asked of asking) asked.destroy();
      server.closeAllConnections();
      server.close();
    },
  };
  open.add(proxy);
  return proxy;
}

/** Every proxy still listening, so a run that is stopped can close them all. */
const open = new Set();

/** Closes every proxy still open. Closing one twice does nothing. */
export function closeProxies() {
  for (const proxy of [...open]) proxy.close();
}

/** How many proxies are listening. */
export const openProxies = () => open.size;
