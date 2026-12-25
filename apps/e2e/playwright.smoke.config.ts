import { defineConfig } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';

import whole from './playwright.config';

/**
 * The smoke lane: the acceptance suite's own servers, worlds and projects, and of
 * its scenarios only those tagged `@smoke`. It is what a push and a pull request
 * run. The whole suite (`playwright.config.ts`) runs each night and before a
 * release, so a scenario outside this lane can break and be seen a day late: what
 * is tagged is what must never reach `main` broken.
 *
 * The tag is written on the scenario, in its `.feature`, where a reader of the
 * requirement sees it. `scripts/smoke-integrity.mjs` holds the lane to an exact
 * count, so untagging one is a failure and not a quieter run.
 *
 * `outputDir` is its own, as each lane's is: sharing one would have this lane's
 * `bddgen` delete the whole suite's generated specs.
 */
const testDir = defineBddConfig({
  features: 'features/acceptance/**/*.feature',
  steps: ['steps/acceptance/**/*.ts', '../../packages/e2e-kit/src/steps/*.ts'],
  tags: '@smoke',
  outputDir: '.features-gen-smoke',
});

export default defineConfig({ ...whole, testDir, outputDir: 'test-results-smoke' });
