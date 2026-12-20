#!/usr/bin/env node
// Census's layout shift measurer: how much each page of an app moves when its
// responses arrive late, read by a real browser through a proxy that delays them
// (the rules are in lib/collect/layout-shift.ts, CONDITIONS).
//
//   node scripts/layout-shift.mjs --self-check
//   node scripts/layout-shift.mjs --app <workspace> --source production \
//     --in <file.json> --out <file.json> [--checked]
//
// `--self-check` reads the control pages of fixtures/layout-shift/ and nothing
// else. It exits 1 unless each one reads its known figure, and the two that have
// none come back without one. A measurer that cannot see a shift it was shown
// would publish a false 0, so every measurement starts with it; `--checked` is for
// a caller that has just run it.
//
// `--in` holds the app's `serve` entry and its routes. This script never reads git:
//
//   { "serve": { "url": "https://example.com", "paths": ["/report/sample"] },
//     "routes": { "local": ["/", "/report/[id]"], "production": ["/"] } }
//
// `routes.local` is what the checkout has; `routes.production`, what the published
// commit has, left out when that commit is not known. `--out` gets that side as the
// measurement holds it: every URL with its figures, with the reason it has none, or
// as absent. Exit 0 when the side was measured, 1 when it was not (the file then
// holds the reason), 2 when the command is wrong.
//
// Nothing a visit would count leaves the machine: other hosts and Vercel's own paths
// are blocked, and every URL carries `va-disable=1`. Its work is behind `main()`,
// so importing it runs nothing.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
import { measureUrl } from './layout-shift/page.mjs';

const FIXTURES = fileURLToPath(new URL('../fixtures/layout-shift', import.meta.url));
const INSTALL = 'pnpm --filter @gate/visual-diff exec playwright install chromium';

const log = (line) => console.log(line);

const path = z.string().startsWith('/');
const inputSchema = z.object({
  serve: z.object({
    url: z.url({ protocol: /^https$/ }),
    paths: z.array(path).default([]),
  }),
  routes: z.object({ local: z.array(path), production: z.array(path).optional() }),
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

/** Every control page at both viewports, and again with a late paint. The problems found. */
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
    return problems.filter(Boolean);
  } finally {
    await server.close();
  }
}

/** The paths the site's sitemap lists. None when it has none; any other failure is the side's. */
async function readSitemap(origin) {
  const answer = await fetch(`${origin}${withOptOut('/sitemap.xml')}`);
  if (answer.status === 404) return [];
  if (!answer.ok) throw new Error(`the sitemap answered ${answer.status}`);
  return sitemapPaths(await answer.text());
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

/** Production as the measurement holds it, from its own sitemap and the input's routes. */
export async function measureProduction(browser, { serve, routes }) {
  const { origin } = new URL(serve.url);
  const until = Date.now() + CONDITIONS.app;
  const side = { routes: routes.production, sitemap: await readSitemap(origin) };
  const every = [...new Set([...routes.local, ...(routes.production ?? [])])];
  const urls = knownUrls(every, side.sitemap, serve.paths);
  // A URL that only a route the published code lacks would answer is absent, and not asked for.
  const asked = urls.filter(
    (url) =>
      routeOf(url, side.routes ?? every) !== undefined ||
      routeOf(url, every) === undefined,
  );
  const loadAll = (list) =>
    pooled(
      list.flatMap((url) => VIEWPORT_NAMES.map((viewport) => ({ url, viewport }))),
      CONDITIONS.contexts,
      (job) => measureUrl(browser, { ...job, origin, until }),
    );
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
  return shiftSide(
    passes.map((pass) => pass.load),
    { urls, routes: every, side },
  );
}

/** Why there is no browser. Playwright names a missing one only in its message. */
export function browserReason(cause) {
  const message = String(cause.message);
  if (!message.includes("Executable doesn't exist"))
    return `the browser did not start: ${message.split('\n')[0]}`;
  log(`No browser installed. Install it with: ${INSTALL}`);
  return 'no browser installed';
}

/** The control pages, then the app: the side measured, or the reason it is not. */
async function measureApp(browser, { input, checked }) {
  const problems = checked ? [] : await selfCheck(browser);
  if (problems.length > 0)
    return { state: 'unmeasured', reason: `the control failed: ${problems[0]}` };
  try {
    return await measureProduction(browser, input);
  } catch (cause) {
    return { state: 'unmeasured', reason: cause.cause?.message ?? cause.message };
  }
}

/** Runs `work` with a browser, or `without` with the reason there is none. */
async function withBrowser(work, without) {
  let browser;
  try {
    browser = await launchBrowser();
  } catch (cause) {
    return without(browserReason(cause));
  }
  try {
    return await work(browser);
  } finally {
    await browser.close();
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
        app: { type: 'string' },
        source: { type: 'string' },
        in: { type: 'string' },
        out: { type: 'string' },
      },
    }));
  } catch (cause) {
    return { problem: cause.message };
  }
  if (values['self-check']) return { selfCheck: true };
  const missing = ['app', 'source', 'in', 'out'].find((name) => !values[name]);
  if (missing) return { problem: `--${missing} is missing` };
  if (values.source !== 'production')
    return { problem: `--source ${values.source}: only production can be measured` };
  return values;
}

/** The input file, checked; a malformed one names its failing fields. */
function readInput(file) {
  const parsed = inputSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success) throw new Error(`${file}: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

async function runSelfCheck() {
  const problems = await withBrowser(selfCheck, (reason) => [reason]);
  for (const problem of problems) log(`The control failed: ${problem}`);
  return problems.length === 0 ? 0 : 1;
}

async function runApp({ app, source, in: file, out, checked }) {
  const input = readInput(file);
  const started = Date.now();
  const side = await withBrowser(
    (browser) => measureApp(browser, { input, checked }),
    (reason) => ({ state: 'unmeasured', reason }),
  );
  writeFileSync(out, `${JSON.stringify(side, null, 2)}\n`);
  const seconds = Math.round((Date.now() - started) / 1000);
  log(`${app}, ${source}: ${side.reason ?? 'measured'}, ${seconds} s`);
  return side.state === 'measured' ? 0 : 1;
}

/** @returns {Promise<number>} the exit code */
export async function main(args = process.argv.slice(2)) {
  const command = readCommand(args);
  if (command.problem) {
    log(command.problem);
    return 2;
  }
  return command.selfCheck ? runSelfCheck() : runApp(command);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = await main();
