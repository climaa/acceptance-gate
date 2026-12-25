// One load of one URL in a browser context of its own: open it through the proxy,
// wait until it is at rest, scroll it through releasing each late image where it
// belongs, and read the figure. The functions that run inside the page are thin:
// they state facts, and lib/collect/layout-shift.ts decides.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { VIEWPORTS } from '@gate/visual-diff/policy';

import {
  CONDITIONS,
  documentProblem,
  imagesByUrl,
  loadProblem,
  nextToPlace,
  urlLimit,
} from '../../lib/collect/layout-shift.ts';
import { withOptOut } from '../../lib/collect/route-urls.ts';
import { startProxy } from './proxy.mjs';
import { createFreeRelease, createRelease, sleep } from './release.mjs';

/** How often the page and the waits are looked at. */
const POLL = 50;
/** After a scroll, before a late image is placed there. */
const AFTER_SCROLL = 200;

/** The library's browser build. Its package exports no path to it, so it is read beside its entry. */
const LIBRARY = join(
  dirname(createRequire(import.meta.url).resolve('web-vitals/attribution')),
  'web-vitals.attribution.iife.js',
);

/** In the page: what the library and the browser say has shifted and painted so far. */
function installMeter(library) {
  if (window.top !== window) return;
  const meter = { value: 0, calls: 0, lastShift: 0, painted: false };
  window.__meter = meter;
  const observe = (type, seen) =>
    new PerformanceObserver((list) => list.getEntries().forEach(seen)).observe({
      type,
      buffered: true,
    });
  library.onCLS(
    ({ value, attribution }) => {
      Object.assign(meter, { value, moved: attribution.largestShiftTarget });
      meter.calls += 1;
    },
    { reportAllChanges: true },
  );
  library.onLCP(
    ({ value, attribution }) => {
      meter.paint = { value, largest: attribution.target };
    },
    { reportAllChanges: true },
  );
  observe('layout-shift', (entry) => (meter.lastShift = entry.startTime));
  observe(
    'paint',
    (entry) => (meter.painted ||= entry.name === 'first-contentful-paint'),
  );
}

/** In the page: the meter and where the page stands, two frames from now. */
async function readMeter() {
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  await frame();
  await frame();
  return {
    ...window.__meter,
    now: performance.now(),
    height: document.documentElement.scrollHeight,
    viewport: innerHeight,
    scrollY,
    path: location.pathname,
  };
}

/** In the page: the images still loading, and the view they are in. */
function readImages() {
  const boxOf = (image) => {
    const [rect] = image.getClientRects();
    if (!rect) return undefined;
    const { top, bottom, left, right } = rect;
    return { top, bottom, left, right };
  };
  const stated = (image) => {
    const style = image.computedStyleMap();
    return {
      url: image.currentSrc || image.src,
      width: String(style.get('width')),
      height: String(style.get('height')),
      ratio: String(style.get('aspect-ratio')),
      box: boxOf(image),
    };
  };
  return {
    painted: window.__meter?.painted === true,
    view: { width: innerWidth, height: innerHeight, scrollY },
    images: [...document.images].filter((image) => !image.complete).map(stated),
  };
}

/** In the page. By script, never by input: the metric leaves out what follows an input. */
const scrollPageTo = (top) => window.scrollTo({ top, behavior: 'instant' });

/** Why a load gives no figure, when that is known before it has been read. */
class Unmeasured extends Error {}

/** Waits for `met`, and gives up once the load is over: nothing waits on a closed page. */
async function until(load, met) {
  while (!met()) {
    if (load.over) throw new Unmeasured('stopped');
    await sleep(POLL);
  }
}

/** Follows the requests, so that a pending one keeps the page from being at rest. */
function followRequests({ page, traffic }) {
  const ended = (request) => {
    traffic.pending.delete(request);
    traffic.last = Date.now();
  };
  page.on('request', (request) => {
    // An event stream never ends.
    if (request.resourceType() !== 'eventsource')
      traffic.pending.set(request, {
        url: request.url(),
        type: request.resourceType(),
        since: Date.now(),
      });
    traffic.last = Date.now();
  });
  page.on('requestfinished', ended);
  page.on('requestfailed', ended);
}

/** Tells the release what the page draws, for as long as the load lasts. */
async function watchImages(load) {
  const { page, proxy, release } = load;
  while (!load.over) {
    // The page may be between two documents: the next look finds the new one.
    const seen = await page.evaluate(readImages).catch(() => undefined);
    if (seen?.painted) {
      const own = seen.images.map((image) => ({
        ...image,
        // As the proxy was asked for it: no origin, no fragment.
        url: image.url.replace(proxy.base, '').split('#')[0],
      }));
      release.look(imagesByUrl(own, seen.view));
    }
    await sleep(POLL);
  }
}

/** A request as the proxy was asked for it: no origin, no fragment. */
const askedAs = ({ proxy }, url) => url.slice(proxy.base.length).split('#')[0];

/**
 * Drops the fetches whose answer has been sent whole: the browser never says that one
 * is over when the page does not read its body, and the page would never be at rest.
 */
function dropSent(load) {
  const { proxy, traffic } = load;
  for (const [request, { url, type, since }] of traffic.pending) {
    const at = type === 'fetch' ? proxy.sentAt(askedAs(load, url), since) : undefined;
    if (at === undefined) continue;
    traffic.pending.delete(request);
    traffic.last = Math.max(traffic.last, at);
  }
}

/** A request the page is still owed, and not a late image that waits its turn. */
const isOwed = (load, { url }) => !load.release.waiting().includes(askedAs(load, url));

/** At rest: painted, and no shift and no request for `quiet`, the images that wait their turn apart. */
async function atRest(load, quiet = CONDITIONS.quiet) {
  const { page, traffic } = load;
  for (;;) {
    const meter = await page.evaluate(readMeter);
    dropSent(load);
    const pending = [...traffic.pending.values()].some((asked) => isOwed(load, asked));
    const still = Math.min(Date.now() - traffic.last, meter.now - meter.lastShift);
    if (meter.painted && !pending && still > quiet) return meter;
    if (!meter.painted && Date.now() - load.ready > CONDITIONS.neverPaints)
      throw new Unmeasured('never painted');
    await sleep(POLL);
  }
}

/** Opens the URL and refuses at once a document that cannot be read. */
async function open(load) {
  const { page, proxy, url } = load;
  let failure;
  try {
    await page.goto(`${proxy.base}${withOptOut(url)}`, {
      waitUntil: 'domcontentloaded',
      timeout: 0, // the load has its own limit
    });
  } catch (cause) {
    failure = cause;
  }
  const problem = documentProblem(proxy.seen.document);
  if (problem) throw new Unmeasured(problem);
  if (failure) throw failure;
  load.ready = Date.now();
}

/** Releases, one at a time and from the top, the late images above `end`. */
async function placeImages(load, end) {
  const { page, release } = load;
  for (;;) {
    const looks = release.looks();
    await until(load, () => release.looks() >= looks + 2);
    const next = nextToPlace(release.waiting(), release.images(), end);
    if (next === undefined) return;
    await page.evaluate(scrollPageTo, Math.max(0, next.top));
    await sleep(AFTER_SCROLL);
    release.place(next.url);
    load.placed += 1;
    await until(load, () => !release.isHeld(next.url));
    await atRest(load, CONDITIONS.quietAfterImage);
  }
}

const loadingInView = (release) =>
  [...release.images().values()].some((image) => image.inView && image.reserved);

/** Down the page, one viewport a step, until its end has been on screen. */
async function scrollThrough(load) {
  const { page, release } = load;
  let reached = 0;
  for (;;) {
    await placeImages(load, reached + load.viewportHeight);
    const at = await page.evaluate(readMeter);
    reached = Math.max(reached, at.scrollY);
    const last = at.height - at.viewport;
    if (reached >= last - 1 && at.scrollY >= last - 1) return;
    reached = Math.min(reached + at.viewport, last);
    await page.evaluate(scrollPageTo, reached);
    await sleep(CONDITIONS.step);
    await until(load, () => !loadingInView(release));
  }
}

/** The whole load, from its address to its figure. */
async function read(load) {
  await open(load);
  const { height, viewport } = await atRest(load);
  load.limit(urlLimit(height, viewport, load.limits));
  await scrollThrough(load);
  const { value, calls, moved, path } = await atRest(load);
  const problem = loadProblem({
    asked: new URL(load.url, load.proxy.base).pathname,
    ended: path,
    calls,
    tooSoon: load.release.wentTooSoon(),
    held: load.release.held(),
    failed: load.proxy.seen.failed,
    blocked: [...load.blocked, ...load.proxy.seen.blocked],
  });
  if (problem) throw new Unmeasured(problem);
  return { value, ...(moved ? { moved } : {}) };
}

/**
 * The clean load: nothing is held and nothing is scrolled, since a scroll by script
 * would not end the metric and one by input would. Its figure is the last candidate
 * the page had named once it was at rest.
 */
async function readPaint(load) {
  await open(load);
  const { paint, path } = await atRest(load);
  const problem = loadProblem({
    asked: new URL(load.url, load.proxy.base).pathname,
    ended: path,
    calls: paint === undefined ? 0 : 1,
    tooSoon: false,
    held: [],
    failed: load.proxy.seen.failed,
    blocked: [...load.blocked, ...load.proxy.seen.blocked],
  });
  if (problem) throw new Unmeasured(problem);
  return { paint: paint.value, ...(paint.largest ? { largest: paint.largest } : {}) };
}

/** A limit that can be put back once the page's height is known, never past `most`. */
function timeLimit(most, base) {
  const started = Date.now();
  let timer;
  let expire;
  const expired = new Promise((_, failed) => {
    expire = () => failed(new Unmeasured('timed out'));
  });
  // It may go off before anyone waits for it, and an unheard rejection ends the process.
  expired.catch(() => undefined);
  const set = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(expire, Math.max(0, Math.min(started + ms, most) - Date.now()));
  };
  set(base);
  return { set, expired, stop: () => clearTimeout(timer) };
}

const isElsewhere = (base) => (url) =>
  url.protocol.startsWith('http') &&
  (url.origin !== base || url.pathname.startsWith('/_vercel/'));

/** The first line of a failure, without the proxy's address, which says nothing to a reader. */
const reasonOf = (cause) =>
  cause instanceof Unmeasured
    ? cause.message
    : `did not load: ${String(cause.message)
        .split('\n')[0]
        .replace(/ at http:\S+/, '')}`;

/** What the server said, for the record: its not-found page is a 404 whatever its status. */
function answerOf({ document, matched }) {
  return {
    ...(document === undefined
      ? {}
      : { status: document.notFound ? 404 : document.status }),
    ...(typeof matched === 'string' ? { matched } : {}),
  };
}

/**
 * Load `url` once and say how much it shifted, or how long its largest element took to
 * paint, or why that is not known. Never
 * throws: one URL that fails costs no other its figure.
 * @param {import('playwright').Browser} browser
 * @param {{ origin: string, host?: string, url: string, viewport: 'mobile' | 'desktop',
 *   styles?: number, clean?: boolean, until?: number,
 *   limits?: { urlBase: number, urlMost: number } }} job
 *   `until` is when the app's own time ends; `limits`, one URL's, CONDITIONS' by default.
 *   `clean` reads the largest paint with nothing held, in place of the shift.
 */
export async function measureUrl(browser, job) {
  const { origin, host, url, viewport, styles, clean, until: end = Infinity } = job;
  const { limits = CONDITIONS } = job;
  const context = await browser.newContext({
    viewport: VIEWPORTS[viewport],
    deviceScaleFactor: 1,
    colorScheme: 'light',
    serviceWorkers: 'block',
  });
  const release = clean ? createFreeRelease() : createRelease({ styles });
  const proxy = await startProxy({ origin, host, release });
  const limit = timeLimit(end, limits.urlBase);
  const blocked = [];
  let outcome;
  const load = {
    url,
    proxy,
    release,
    blocked,
    viewportHeight: VIEWPORTS[viewport].height,
    traffic: { pending: new Map(), last: Date.now() },
    limit: limit.set,
    limits,
    placed: 0,
    over: false,
  };
  try {
    // One script: Playwright gives each its own scope, so a second would not see the library.
    const library = readFileSync(LIBRARY, 'utf8');
    await context.addInitScript({ content: `${library};(${installMeter})(webVitals);` });
    await context.route(isElsewhere(proxy.base), (route) => {
      blocked.push({ type: route.request().resourceType(), url: route.request().url() });
      return route.abort();
    });
    load.page = await context.newPage();
    followRequests(load);
    watchImages(load);
    outcome = await Promise.race([(clean ? readPaint : read)(load), limit.expired]);
  } catch (cause) {
    outcome = { reason: reasonOf(cause) };
  } finally {
    load.over = true;
    limit.stop();
    await context.close().catch(() => undefined);
    proxy.close();
  }
  return {
    load: { url, viewport, ...answerOf(proxy.seen), ...outcome },
    delayed: proxy.seen.delayed,
    placed: load.placed,
    blocked: [...blocked, ...proxy.seen.blocked],
  };
}
