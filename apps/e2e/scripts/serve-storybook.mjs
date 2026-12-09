#!/usr/bin/env node
// Serves the built Storybook (apps/storybook/storybook-static) on the port the
// acceptance suite names, for as long as Playwright keeps this process alive.
//
// The differ's own static server, not a second one: it is loopback only, lists no
// directories and sends no caching headers, which is everything a suite reading one
// build needs. `turbo run e2e` builds Storybook first (turbo.json, the e2e task).
//
// Usage: node scripts/serve-storybook.mjs <port>
//
// The work is behind the entry-point check at the bottom, so importing this module
// (its unit test does) runs nothing.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { createStaticServer } from '@gate/visual-diff/static-server';

/** The build `turbo run e2e` makes before the suite boots. */
export const STORYBOOK_STATIC = path.join(
  import.meta.dirname,
  '..',
  '..',
  'storybook',
  'storybook-static',
);

/**
 * The port an argument names, or `null` when it names none: a pinned port is the
 * whole point, so an ephemeral 0 is refused like any other non-port.
 * @param {string | undefined} arg
 * @returns {number | null}
 */
export function portFrom(arg) {
  const port = Number(arg);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
}

/**
 * Serves `root` on `port` until the returned `close` is called.
 * @param {number} port
 * @param {string} [root]
 */
export function serveStorybook(port, root = STORYBOOK_STATIC) {
  return createStaticServer(root).listen(port);
}

const isEntryPoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntryPoint) {
  const port = portFrom(process.argv[2]);
  if (port === null) {
    console.error('usage: node scripts/serve-storybook.mjs <port>');
    process.exit(2);
  }

  const server = await serveStorybook(port);
  console.log(`storybook-static on http://127.0.0.1:${server.port}`);

  const stop = () => server.close().then(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
