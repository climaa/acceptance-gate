// Smoke-lane integrity guard. Fails if the lane still exits 0 while claiming less
// than it did.
//
// The smoke lane is what a push and a pull request run of the acceptance suite:
// the scenarios tagged `@smoke`. Taking the tag off one makes every push quicker
// and checks less, with nothing red to say so. This is the tripwire: it runs
// before `playwright test` in `test:smoke`.
//
// The checks themselves live in `@gate/e2e-kit/suite-integrity`, shared with the
// other lanes' guards; what is this lane's own is here.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runIntegrityCheck } from '@gate/e2e-kit/suite-integrity';

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const CONFIG = 'playwright.smoke.config.ts';

const SMOKE_TAG = '@smoke';

/**
 * On the Feature the tag would put every scenario of the file in the lane,
 * the next one added included: a push would grow slower by accident, and the
 * count below would only say a number moved. It goes on each scenario.
 */
function checkSmokeTags(file, feature) {
  return feature.featureTags
    .filter(({ tag }) => tag === SMOKE_TAG)
    .map(
      ({ line }) =>
        `${file}:${line} — ${SMOKE_TAG} on the Feature puts every scenario of this file ` +
        `in the smoke lane, including the next one added. Put it on each scenario that belongs there.`,
    );
}

/**
 * Scenarios, not Playwright tests: 6 blog + 2 census + 3 manual + 1 Storybook +
 * 13 visual-diff console. The critical path of each app, chosen by the owner on
 * 25 Dec 2026.
 *
 * Exact equality, not a floor, as the whole suite's count is. Raising it with a
 * newly tagged scenario is a two-line diff; LOWERING it takes a scenario out of
 * what every push checks, and belongs in its own hand-authored PR with the
 * reason written down.
 */
const EXPECTED_SMOKE_SCENARIOS = 25;

runIntegrityCheck({
  name: 'smoke-lane',
  workspace,
  config: CONFIG,
  featuresDir: 'features/acceptance',
  expected: EXPECTED_SMOKE_SCENARIOS,
  expectedName: 'EXPECTED_SMOKE_SCENARIOS',
  checkTags: checkSmokeTags,
});
