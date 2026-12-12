import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { defineConfig, devices } from '@playwright/test';

/**
 * The DOCS lane — the manual's stills, never the acceptance suite and never
 * `pnpm gate`. `pnpm manual:stills` (apps/manual/scripts/stills.mjs) builds the
 * console and runs this config; nothing else should.
 *
 * Its world is the parent's `sample` world: an empty data directory, which is
 * what the deployed console serves, seeded by the same script the acceptance
 * suite uses and served by one `next start`. The directory is a fresh temporary
 * one per run, so the lane never reads or disturbs the acceptance worlds.
 *
 * The port is its own (3291 unless `STILLS_PORT` says otherwise): the
 * acceptance lane owns 3200–3204 and may be running under the gate while a
 * person takes stills. `reuseExistingServer` is off for the same reason — a
 * server already on the port is somebody else's, and a still of it would show
 * the wrong world.
 */

const PORT = Number(process.env.STILLS_PORT ?? 3291);
const BASE_URL = `http://localhost:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'manual-stills-sample-'));

if (process.env.CI) {
  throw new Error(
    "playwright.docs.config.ts takes the manual's stills for a person to review and commit: it has no meaning in CI.",
  );
}

export default defineConfig({
  testDir: 'docs',
  outputDir: 'test-results-docs',
  reporter: [['list']],
  // One browser, one page, the steps in order: a still is never retried into
  // existence, and a run that fails says why and writes nothing.
  workers: 1,
  retries: 0,
  timeout: 300_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: BASE_URL,
    // §8.1: the web's still is 1280 × 820, the preset's 1280 × 720 overridden.
    viewport: { width: 1280, height: 820 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
  },
  webServer: {
    command: `node scripts/seed-visual-diff.mjs ${DATA_DIR} --empty && pnpm --filter @gate/visual-diff-ui exec next start --port ${PORT}`,
    url: BASE_URL,
    env: { VISUAL_DIFF_DATA_DIR: DATA_DIR, VISUAL_DIFF_FAKE_DOCKER: '0' },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
