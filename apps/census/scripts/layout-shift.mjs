#!/usr/bin/env node
// Census's layout shift measurer: how much each page of an app moves when its
// responses arrive late, read by a real browser through a proxy that delays them
// (the rules are in lib/collect/layout-shift.ts, CONDITIONS).
//
//   node scripts/layout-shift.mjs --self-check
//   node scripts/layout-shift.mjs --app <workspace> --source production \
//     --in <file.json> --out <file.json> [--checked]
//   node scripts/layout-shift.mjs --app <workspace> --source local --root <checkout> \
//     --in <file.json> --out <file.json> [--checked]
//   node scripts/layout-shift.mjs --tags <https address>
//
// census's layout shift stage (scripts/layout-shift-stage.mjs) spawns it for each.
//
// `--tags` asks for the site's first page and prints one line of JSON: the version
// and the commit its HTML states, or `{"reason": …}` when it could not be read, and
// then exits 1. It opens no browser.
//
// `--self-check` reads the control pages of fixtures/layout-shift/ and nothing
// else. It exits 1 unless each one reads its known figure, and the two that have
// none come back without one. A measurer that cannot see a shift it was shown
// would publish a false 0, so every measurement starts with it; `--checked` is for
// a caller that has just run it.
//
// `--in` holds the app's `serve` entry and its routes. This script is given its
// routes and never reads them from git:
//
//   { "serve": { "url": "https://example.com", "paths": ["/report/sample"],
//                "env": { "DATA_DIR": "fixtures/empty" },
//                "localSkip": { "/changelog": "built from fixture releases" } },
//     "routes": { "local": ["/", "/report/[id]"], "production": ["/"] },
//     "asked": ["/", "/blog/a"],
//     "rewrites": { "/": "/[locale]" } }
//
// `routes.local` is what the checkout has; `routes.production`, what the published
// commit has, left out when that commit is not known. `asked` is what production
// was asked for, so the local side is asked for the same URLs and its own
// sitemap's. `rewrites` is the route production said answers an address that does
// not fit it: `next start` never says, so the local side is told. `--out` gets that
// side as the measurement holds it: every URL with its figures, with the reason it
// has none, or as absent. Exit 0 when the side was measured, 1 when it was not (the
// file then holds the reason), 2 when the command is wrong.
//
// `--source local` builds the app in `--root` with its own build script, then
// serves it with `next start` on a free port of the loopback. Both run in a
// process group of their own, with PATH, HOME and `serve.env` only, and the
// group's id is written to `<out>.pgid` while it lives: a caller that had to
// SIGKILL this process stops that group. An untracked `.env` file in the app
// leaves the side unmeasured, since Next would load it; git is asked which are
// tracked, and nothing in them is read. Whatever ends the run, a signal or the
// loss of the parent process included, the browser, the proxies and the group
// are closed first (scripts/layout-shift/clean-up.mjs).
//
// Nothing a visit would count leaves the machine: other hosts and Vercel's own paths
// are blocked, and every URL carries `va-disable=1`. Its work is behind `main()`,
// so importing it runs nothing.
import { readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { launchBrowser } from '@gate/visual-diff/capture';
import { createStaticServer, LOOPBACK_HOST } from '@gate/visual-diff/static-server';
import { z } from 'zod';

import {
  CONDITIONS,
  CONTROL_PAGES,
  CONTROL_STYLES_HELD,
  controlProblem,
  INSTALL_BROWSER,
  NO_BROWSER,
  PAINT_CONTROLS,
  paintControlProblem,
  paintToRepeat,
  PASSES,
  recorded,
  shiftSide,
  toRepeat,
  VIEWPORT_NAMES,
} from '../lib/collect/layout-shift.ts';
import {
  knownUrls,
  routeOf,
  sitemapPaths,
  withOptOut,
} from '../lib/collect/route-urls.ts';
import { publishedIn } from '../lib/collect/unreleased.ts';
import { createCleanUp, stopOn } from './layout-shift/clean-up.mjs';
import { measureUrl } from './layout-shift/page.mjs';
import {
  build,
  childEnv,
  freePort,
  start,
  untrackedEnv,
} from './layout-shift/server.mjs';

const FIXTURES = fileURLToPath(new URL('../fixtures/layout-shift', import.meta.url));

const log = (line) => console.log(line);

const path = z.string().startsWith('/');
const inputSchema = z.object({
  serve: z.object({
    url: z.url({ protocol: /^https$/ }).optional(),
    paths: z.array(path).default([]),
    env: z.record(z.string().min(1), z.string()).default({}),
    localSkip: z.record(path, z.string().min(1)).default({}),
  }),
  routes: z.object({ local: z.array(path), production: z.array(path).optional() }),
  asked: z.array(path).default([]),
  rewrites: z.record(path, path).default({}),
});

/** `work` over every job, so many at a time; the results in the jobs' order. */
export async function pooled(jobs, size, work) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const at = next;
      next += 1;
      results[at] = await work(jobs[at]);
    }
  };
  await Promise.all(Array.from({ length: size }, worker));
  return results;
}

/** One control page's clean load at one viewport: its problem, logged with its figure. */
async function checkPaint(browser, origin, { page, viewport }) {
  const { load } = await measureUrl(browser, {
    origin,
    url: `/${page.file}`,
    viewport,
    clean: true,
  });
  const problem = paintControlProblem(page, load);
  const read = load.reason ?? `largest paint ${Math.round(load.paint)} ms`;
  log(`${problem ? '✗' : '✓'} ${page.file} ${viewport}, clean: ${read}`);
  return problem;
}

/**
 * Every control page at both viewports, and again with a late paint; then the pages
 * read clean, for their largest paint. The problems found.
 */
export async function selfCheck(browser) {
  const server = await createStaticServer(FIXTURES).listen();
  const origin = `http://${LOOPBACK_HOST}:${server.port}`;
  const jobs = CONTROL_PAGES.flatMap((page) =>
    (page.paintsLate ? [0, CONTROL_STYLES_HELD] : [0]).flatMap((styles) =>
      VIEWPORT_NAMES.map((viewport) => ({ page, styles, viewport })),
    ),
  );
  try {
    const problems = await pooled(
      jobs,
      CONDITIONS.contexts,
      async ({ page, styles, viewport }) => {
        const { load } = await measureUrl(browser, {
          origin,
          url: `/${page.file}`,
          viewport,
          styles,
        });
        const problem = controlProblem(page, load);
        const held = styles > 0 ? `, styles held ${styles} ms` : '';
        log(
          `${problem ? '✗' : '✓'} ${page.file} ${viewport}${held}: ${load.reason ?? recorded(load.value)}`,
        );
        return problem;
      },
    );
    const clean = CONTROL_PAGES.filter(({ file }) => PAINT_CONTROLS.includes(file));
    const paints = await pooled(
      clean.flatMap((page) => VIEWPORT_NAMES.map((viewport) => ({ page, viewport }))),
      CONDITIONS.contexts,
      (job) => checkPaint(browser, origin, job),
    );
    return [...problems, ...paints].filter(Boolean);
  } finally {
    await server.close();
  }
}

/**
 * A loopback page's status and text, asked for by the name `host`. Only here can
 * the name be chosen: `fetch` sends the URL's own.
 */
function getLoopback(address, { host, limit }) {
  return new Promise((done, failed) => {
    const asked = http.get(address, { headers: { host }, timeout: limit }, (answer) => {
      const chunks = [];
      answer.on('data', (chunk) => chunks.push(chunk));
      answer.on('end', () =>
        done({ status: answer.statusCode, text: Buffer.concat(chunks).toString() }),
      );
      answer.on('error', failed);
    });
    asked.on('timeout', () => asked.destroy(new Error('the sitemap timed out')));
    asked.on('error', failed);
  });
}

/** A page's status and text within `limit`; by the name `host` when there is one. */
async function getText(address, { host, limit }) {
  if (host !== undefined) return getLoopback(address, { host, limit });
  const answer = await fetch(address, { signal: AbortSignal.timeout(limit) });
  return { status: answer.status, text: await answer.text() };
}

/** The paths the site's sitemap lists. None when it has none; any other failure is the side's. */
export async function readSitemap(origin, { host, limit }) {
  const { status, text } = await getText(`${origin}${withOptOut('/sitemap.xml')}`, {
    host,
    limit,
  });
  if (status === 404) return [];
  if (status < 200 || status >= 300) throw new Error(`the sitemap answered ${status}`);
  return sitemapPaths(text);
}

/** `2 images, 1 html`, or `nothing`. */
const counted = (counts) =>
  Object.entries(counts)
    .map(([kind, count]) => `${count} ${kind}`)
    .join(', ') || 'nothing';

/** One URL at one viewport: each pass, what was made late, what was blocked, what moved. */
function logUrl(passes) {
  const [{ load }] = passes;
  const read = passes.map((pass) => pass.load.reason ?? recorded(pass.load.value));
  const last = passes.at(-1);
  const blocked = [
    ...new Set(
      passes
        .flatMap((pass) => pass.blocked)
        .map(({ type, url }) => `${type} ${new URL(url).host}`),
    ),
  ];
  const moved = passes.find((pass) => pass.load.moved)?.load.moved;
  log(`${load.url} ${load.viewport}: ${read.join(' · ')}`);
  log(`  delayed ${counted(last.delayed)}; placed ${last.placed}`);
  if (blocked.length > 0) log(`  blocked ${blocked.join(', ')}`);
  if (moved) log(`  moved ${moved}`);
}

function logAll(passes) {
  const groups = new Map();
  for (const pass of passes) {
    const key = `${pass.load.url} ${pass.load.viewport}`;
    groups.set(key, [...(groups.get(key) ?? []), pass]);
  }
  for (const group of groups.values()) logUrl(group);
}

/** Every route either side has. */
const everyRoute = (routes) => [
  ...new Set([...routes.local, ...(routes.production ?? [])]),
];

/** Each viewport of a URL left out on purpose, with the reason. */
const skipped = (url, why) =>
  VIEWPORT_NAMES.map((viewport) => ({
    url,
    viewport,
    reason: `skipped: ${why}`,
    skipped: true,
  }));

/** Each URL's clean load, and one more of those over the first line; logged. */
async function readPaints(loadAll, urls) {
  const first = (await loadAll(urls, true)).map((pass) => pass.load);
  const again = (await loadAll(paintToRepeat(first), true)).map((pass) => pass.load);
  const loads = [...first, ...again];
  for (const load of loads) {
    const read = load.reason ?? `${Math.round(load.paint)} ms`;
    log(`${load.url} ${load.viewport}, clean: largest paint ${read}`);
  }
  return loads;
}

/**
 * One side, from the URLs it is asked for: each one loaded, those worth it again,
 * and the record. `skip` maps a route to why its URLs are not loaded on this side,
 * and `rewrites` an address to the route that answers it, where the server does not say.
 */
async function measureSide(
  browser,
  { origin, host, urls, every, side, until, limits, kept, skip = {}, rewrites = {} },
) {
  // A URL that only a route this side's code lacks would answer is absent, and not asked for.
  const ownRoutes = side.routes ?? every;
  const own = urls.filter(
    (url) =>
      routeOf(url, ownRoutes, rewrites[url]) !== undefined ||
      routeOf(url, every, rewrites[url]) === undefined,
  );
  const why = (url) => skip[routeOf(url, every, rewrites[url])];
  const matched = (load) => ({ matched: rewrites[load.url], ...load });
  const loadAll = (list, clean = false) =>
    pooled(
      list.flatMap((url) => VIEWPORT_NAMES.map((viewport) => ({ url, viewport }))),
      CONDITIONS.contexts,
      async (job) => {
        const pass = await measureUrl(browser, {
          ...job,
          origin,
          host,
          until,
          limits,
          kept,
          ...(clean && { clean }),
        });
        return { ...pass, load: matched(pass.load) };
      },
    );
  const asked = own.filter((url) => why(url) === undefined);
  const first = await loadAll(asked);
  const again = toRepeat(
    first.map((pass) => pass.load),
    every,
  );
  const passes = [
    ...first,
    ...(await loadAll(Array.from({ length: PASSES - 1 }, () => again).flat())),
  ];
  logAll(passes);
  // After every shift is read: a side short of time loses its paints, never its shifts.
  const paints = await readPaints(loadAll, asked);
  const left = own.filter((url) => why(url) !== undefined);
  for (const url of left) log(`${url}: skipped, ${why(url)}`);
  return shiftSide(
    [
      ...passes.map((pass) => pass.load),
      ...left.flatMap((url) => skipped(url, why(url))).map(matched),
    ],
    { urls, routes: every, side },
    paints,
  );
}

/** Production as the measurement holds it, from its own sitemap and the input's routes. */
export async function measureProduction(browser, { serve, routes }, limits = CONDITIONS) {
  const { origin } = new URL(serve.url);
  const until = Date.now() + limits.app;
  const sitemap = await readSitemap(origin, { limit: limits.urlBase });
  const side = { routes: routes.production, sitemap };
  const every = everyRoute(routes);
  const urls = knownUrls(every, side.sitemap, serve.paths);
  // Every request is counted by the site's host, so what cannot change is asked for once.
  const kept = new Map();
  return measureSide(browser, { origin, urls, every, side, until, limits, kept });
}

/** Why the checkout cannot be measured as it is, before anything is built. */
function checkoutProblem(root, app) {
  const untracked = untrackedEnv(root, app);
  if (untracked.length > 0)
    return `${untracked.join(', ')} in ${app} is not tracked, and Next would load it`;
  return undefined;
}

/**
 * The local side: the app built and served from `root`, asked for production's
 * URLs and its own sitemap's. Its groups are handed to `cleanUp`, which stops them.
 */
export async function measureLocal(
  browser,
  input,
  { root, app, cleanUp, limits = CONDITIONS },
) {
  const { serve, routes, asked, rewrites } = input;
  const until = Date.now() + limits.app;
  const cwd = join(root, app);
  const env = childEnv(serve.env);
  const problem = checkoutProblem(root, app);
  if (problem) return { state: 'unmeasured', reason: problem };
  let pgid;
  const onGroup = (id) => {
    pgid = id;
    cleanUp.group(id);
  };
  const left = () => Math.max(0, until - Date.now());
  const building = Date.now();
  const built = await build({
    cwd,
    env,
    limit: left(),
    budget: limits.cleanUp,
    onGroup,
    log,
  });
  cleanUp.ended(pgid);
  if (built) return { state: 'unmeasured', reason: built };
  log(`Built ${app} in ${Math.round((Date.now() - building) / 1000)} s`);
  const port = await freePort();
  const limit = Math.min(limits.start, left());
  const server = await start({ cwd, env, port, limit, onGroup, log });
  if (server.problem) return { state: 'unmeasured', reason: server.problem };
  const origin = `http://${LOOPBACK_HOST}:${port}`;
  // Production's name, so the app draws what its readers get; its own without one.
  const host = serve.url ? new URL(serve.url).host : `${LOOPBACK_HOST}:${port}`;
  log(`Serving ${app} on ${origin} as ${host}, process group ${server.pgid}`);
  const sitemap = await readSitemap(origin, { host, limit: limits.urlBase });
  const side = { routes: routes.local, sitemap };
  const every = everyRoute(routes);
  const urls = knownUrls(every, [...sitemap, ...asked], serve.paths);
  const skip = serve.localSkip;
  return measureSide(browser, {
    origin,
    host,
    urls,
    every,
    side,
    until,
    limits,
    skip,
    rewrites,
  });
}

/** Why there is no browser. Playwright names a missing one only in its message. */
export function browserReason(cause) {
  const message = String(cause.message);
  if (!message.includes("Executable doesn't exist"))
    return `the browser did not start: ${message.split('\n')[0]}`;
  log(`No browser installed. Install it with: ${INSTALL_BROWSER}`);
  return NO_BROWSER;
}

/** The control pages, then the app: the side measured, or the reason it is not. */
async function measureApp(browser, { input, checked, source, ...local }) {
  const problems = checked ? [] : await selfCheck(browser);
  if (problems.length > 0)
    return { state: 'unmeasured', reason: `the control failed: ${problems[0]}` };
  try {
    return source === 'local'
      ? await measureLocal(browser, input, local)
      : await measureProduction(browser, input, local.limits);
  } catch (cause) {
    return { state: 'unmeasured', reason: cause.cause?.message ?? cause.message };
  }
}

/** Playwright's own signal handlers would exit the moment the browser closed, before a server this run started is stopped. */
const OWN_SIGNALS = { handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false };

/**
 * Runs `work` with a browser, or `without` with the reason there is none.
 * `opened` hears of the browser when the run stops on signals of its own.
 */
async function withBrowser(work, without, opened) {
  let browser;
  try {
    browser = await launchBrowser(opened ? OWN_SIGNALS : {});
  } catch (cause) {
    return without(browserReason(cause));
  }
  opened?.(browser);
  try {
    return await work(browser);
  } finally {
    // A browser handed on is closed by the clean-up, which does not wait on it for ever.
    if (!opened) await browser.close();
  }
}

/** What the command asks for, or what is wrong with it. */
export function readCommand(args) {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        'self-check': { type: 'boolean', default: false },
        checked: { type: 'boolean', default: false },
        tags: { type: 'string' },
        app: { type: 'string' },
        source: { type: 'string' },
        root: { type: 'string' },
        in: { type: 'string' },
        out: { type: 'string' },
      },
    }));
  } catch (cause) {
    return { problem: cause.message };
  }
  if (values['self-check']) return { selfCheck: true };
  if (values.tags !== undefined)
    return URL.parse(values.tags)?.protocol === 'https:'
      ? { tags: values.tags }
      : { problem: `--tags ${values.tags}: expected an https address` };
  const missing = ['app', 'source', 'in', 'out'].find((name) => !values[name]);
  if (missing) return { problem: `--${missing} is missing` };
  if (!['production', 'local'].includes(values.source))
    return { problem: `--source ${values.source}: production or local` };
  if (values.source === 'local' && !values.root)
    return { problem: '--root is missing: local builds the app in a checkout' };
  if (values.source === 'production' && values.root)
    return { problem: '--root is for local: production is not built here' };
  return values;
}

/** The input file, checked; a malformed one names its failing fields. */
function readInput(file, source) {
  const parsed = inputSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success) throw new Error(`${file}: ${z.prettifyError(parsed.error)}`);
  if (source === 'production' && parsed.data.serve.url === undefined)
    throw new Error(`${file}: production needs serve.url`);
  return parsed.data;
}

/** A browser's name: some sites answer another with a page of its own. */
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

/** What the site's first page says about its build, or why it could not be read. */
async function readTags(site, limit) {
  const { origin } = new URL(site);
  const answer = await fetch(`${origin}${withOptOut('/')}`, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(limit),
  });
  // Another host's page, a login's for one, says nothing about this site.
  const ended = answer.url ? new URL(answer.url).origin : origin;
  if (ended !== origin) return { reason: `production redirects to ${ended}` };
  if (!answer.ok) return { reason: `production answered ${answer.status}` };
  return publishedIn(await answer.text());
}

async function runTags(site) {
  const tags = await readTags(site, CONDITIONS.urlBase).catch((cause) => ({
    reason: `production did not answer: ${cause.cause?.message ?? cause.message}`,
  }));
  log(JSON.stringify(tags));
  return tags.reason === undefined ? 0 : 1;
}

async function runSelfCheck() {
  const problems = await withBrowser(selfCheck, (reason) => [reason]);
  for (const problem of problems) log(`The control failed: ${problem}`);
  return problems.length === 0 ? 0 : 1;
}

/**
 * One side of one app. `options` carries the limits and what the clean-up is
 * stopped by; a test passes short limits and stand-ins.
 */
async function runApp({ app, source, root, in: file, out, checked }, options = {}) {
  const { limits = CONDITIONS, ...stopping } = options;
  let input;
  try {
    input = readInput(file, source);
  } catch (cause) {
    log(cause.message);
    return 2;
  }
  const started = Date.now();
  const cleanUp = createCleanUp({
    budget: limits.cleanUp,
    groupFile: `${out}.pgid`,
    log,
  });
  const undo = stopOn(cleanUp, { ...stopping, log });
  let side;
  try {
    side = await withBrowser(
      (browser) =>
        measureApp(browser, { input, checked, source, root, app, cleanUp, limits }),
      (reason) => ({ state: 'unmeasured', reason }),
      cleanUp.browser,
    );
  } finally {
    await cleanUp.run();
    undo();
  }
  writeFileSync(out, `${JSON.stringify(side, null, 2)}\n`);
  const seconds = Math.round((Date.now() - started) / 1000);
  log(`${app}, ${source}: ${side.reason ?? 'measured'}, ${seconds} s`);
  return side.state === 'measured' ? 0 : 1;
}

/**
 * @param {string[]} args
 * @param {object} [options] limits and stand-ins, for a test
 * @returns {Promise<number>} the exit code
 */
export async function main(args = process.argv.slice(2), options = {}) {
  const command = readCommand(args);
  if (command.problem) {
    log(command.problem);
    return 2;
  }
  if (command.tags) return runTags(command.tags);
  return command.selfCheck ? runSelfCheck() : runApp(command, options);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = await main();
