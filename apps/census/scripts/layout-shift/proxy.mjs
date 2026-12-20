// One load's proxy: it stands between the browser and one origin, on the loopback
// only, and holds each response for as long as its release says. It never caches
// and never lets the browser: a cached image or font reads as a false 0.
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
const LOST = ['image', 'font', 'data'];

const NOT_FOUND_PAGE = 'NEXT_HTTP_ERROR_FALLBACK;404';

/** A redirect inside the site stays inside the proxy; one that leaves it is kept whole. */
export function relativeLocation(location, origins) {
  const own = origins.find(
    (origin) => location === origin || location.startsWith(`${origin}/`),
  );
  return own === undefined ? location : location.slice(own.length) || '/';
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
 * @param {{ origin: string, host?: string, release: object }} options `origin` is
 *   the server asked, `host` the name it is asked by: production's, on both sides.
 * @returns the proxy's own address, what it has `seen`, and `close`.
 */
export async function startProxy({ origin, host = new URL(origin).host, release }) {
  const upstream = new URL(origin);
  /** `delayed` counts responses by kind; `failed` names those that never came whole. */
  const seen = { document: undefined, matched: undefined, delayed: {}, failed: [] };
  const origins = [upstream.origin, `https://${host}`];
  let base;

  const count = (kind) => {
    seen.delayed[kind] = (seen.delayed[kind] ?? 0) + 1;
  };

  async function passDocument(answer, headers, res) {
    const body = await bodyOf(answer);
    seen.document = {
      status: answer.statusCode,
      location: headers.location,
      notFound: body.includes(NOT_FOUND_PAGE),
      compressed: answer.headers['content-encoding'] !== undefined,
    };
    seen.matched = answer.headers['x-matched-path'];
    res.writeHead(answer.statusCode, headers);
    if (await sendDocument(res, answer, body, release)) count('html');
  }

  async function passOn(answer, req, res) {
    const headers = {
      ...without(answer.headers, NOT_RETURNED),
      'cache-control': 'no-store',
    };
    if (headers.location) headers.location = relativeLocation(headers.location, origins);
    const kind = kindOf(req);
    if (kind === 'html') return passDocument(answer, headers, res);
    const streams = String(headers['content-type']).startsWith('text/event-stream');
    const body = streams ? undefined : await bodyOf(answer);
    if (kind !== undefined) {
      await release[kind](req.url);
      if (kind !== 'style') count(kind);
    }
    res.writeHead(answer.statusCode, headers);
    return streams ? answer.pipe(res) : res.end(body);
  }

  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/_vercel/')) {
      res.writeHead(404).end();
      return;
    }
    const lost = (cause) => {
      if (LOST.includes(kindOf(req))) seen.failed.push(`${req.url} (${cause.message})`);
      res.destroy();
    };
    const asked = CLIENTS[upstream.protocol].request(
      {
        hostname: upstream.hostname,
        port: upstream.port || undefined,
        servername: upstream.hostname,
        path: req.url,
        method: req.method,
        headers: sentHeaders(req.headers, { host, base, origin: `https://${host}` }),
        agent: AGENTS[upstream.protocol],
      },
      (answer) => passOn(answer, req, res).catch(lost),
    );
    asked.on('error', lost);
    req.pipe(asked);
  });

  await new Promise((done, failed) => {
    server.once('error', failed);
    server.listen(0, LOOPBACK_HOST, done);
  });
  base = `http://${LOOPBACK_HOST}:${server.address().port}`;
  return {
    base,
    seen,
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}
