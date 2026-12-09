#!/usr/bin/env node
// Serves the built Storybook (apps/storybook/storybook-static) on the port the
// acceptance suite names, for as long as Playwright keeps this process alive.
//
// The differ's own static server, not a second one: it is loopback only, lists no
// directories and sends no caching headers, which is everything a suite reading one
// build needs. `turbo run e2e` builds Storybook first (turbo.json, the e2e task).
//
// Usage: node scripts/serve-storybook.mjs <port>
import path from 'node:path';

import { createStaticServer } from '@gate/visual-diff/static-server';

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port <= 0) {
  console.error('usage: node scripts/serve-storybook.mjs <port>');
  process.exit(2);
}

const root = path.join(import.meta.dirname, '..', '..', 'storybook', 'storybook-static');
const server = await createStaticServer(root).listen(port);
console.log(`storybook-static on http://127.0.0.1:${server.port}`);

const stop = () => server.close().then(() => process.exit(0));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
