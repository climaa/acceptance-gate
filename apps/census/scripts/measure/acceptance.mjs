// The acceptance suite: its scenarios, the lanes that run them and the apps they visit.
import {
  acceptanceValues,
  auditAcceptanceValues,
  auditSuiteCount,
  scenariosOf,
} from '../../lib/collect/acceptance.ts';
import {
  LANE_CONFIG,
  lanesIn,
  scenariosNotRun,
  scenariosRun,
} from '../../lib/collect/bdd-lanes.ts';
import { CHECKOUT_CONFIG } from '../../lib/config.ts';
import { isLocalFeature } from '../../lib/detect.ts';
import { featureName, unmappedFeatures } from '../../lib/features.ts';
import { fail, log } from './io.mjs';

/** Every deployed app's Acceptance value, and the scenarios the acceptance suite runs. */
export function acceptanceInputs(ctx) {
  if (ctx.discovery) return auditAcceptance(ctx);
  const features = featureCounts(ctx);
  return {
    values: acceptanceValues(features.counts, ctx.config, features.notRun),
    suite: features.suite,
  };
}

/**
 * Level 1's Acceptance: the discovered suite, its Gherkin scenarios counted from
 * the text, a Playwright or Cypress suite's spec files counted for the repository.
 */
function auditAcceptance(ctx) {
  const sources =
    ctx.discovery.acceptance.kind === 'gherkin'
      ? ctx.tracked('*.feature').map((file) => ctx.readSource(file))
      : [];
  const suite = auditSuiteCount(ctx.discovery.acceptance, sources);
  return {
    values: auditAcceptanceValues(ctx.discovery.acceptance, suite, ctx.config),
    suite,
  };
}

/**
 * Whether a feature file is in the acceptance suite: under `features/acceptance/`
 * in a checkout seeded from this one; in a discovered one that has no such
 * folder, every feature not under `local/`.
 */
function inSuite(ctx, files) {
  const seeded = (f) => f.includes('/features/acceptance/');
  if (!ctx.discovered || files.some(seeded)) return seeded;
  return (f) => !isLocalFeature(f);
}

/**
 * The lanes the checkout's Playwright configs state, or `undefined` when it has
 * none or one of them cannot be read: every scenario is then counted, as before.
 */
function bddLanes(ctx) {
  const read = ctx
    .tracked('*playwright*.config.*')
    .filter((file) => LANE_CONFIG.test(file))
    .map((file) => lanesIn(file, ctx.readSource(file)));
  const unknown = read.find(({ state }) => state === 'unknown');
  if (unknown) {
    log(`${unknown.config}: ${unknown.why}, so every scenario is counted, run or not`);
    return undefined;
  }
  const lanes = read.flatMap((config) => config.lanes);
  return lanes.length === 0 ? undefined : lanes;
}

/** Each feature file's scenarios: those a lane runs, or all of them with no lane read. */
function scenariosByFile(ctx, files) {
  const lanes = bddLanes(ctx);
  const notRun = [];
  const counted = files.map((file) => {
    const scenarios = scenariosOf(ctx.readSource(file));
    if (lanes === undefined) return [file, scenarios.length];
    const left = scenariosNotRun(lanes, file, scenarios);
    if (left.length > 0) notRun.push({ file, scenarios: left });
    const tags = scenarios.map((scenario) => scenario.tags);
    return [file, scenariosRun(lanes, file, tags)];
  });
  const unrun = notRun.reduce((sum, { scenarios }) => sum + scenarios.length, 0);
  if (unrun > 0) log(`${unrun} scenario(s) written that no lane runs: not counted`);
  return { counted, lanes, notRun };
}

/**
 * Whether a feature file is in the suite once the lanes are read: any a lane runs
 * but the local ones, wherever its folder. With no lane read, the folder says.
 */
const suiteRule = (ctx, files, lanes) =>
  lanes === undefined ? inSuite(ctx, files) : (file) => !isLocalFeature(file);

function featureCounts(ctx) {
  const files =
    ctx.discovered?.featureFiles ?? ctx.tracked('apps/e2e/features/**/*.feature');
  const unattributed = new Set(ctx.discovered?.unattributed ?? []);
  const unmapped = unmappedFeatures(files.map(featureName), ctx.config).filter(
    (name) => !unattributed.has(name),
  );
  if (unmapped.length > 0)
    fail(
      `features missing from ${ctx.elsewhere ? CHECKOUT_CONFIG : 'apps/census/lib/features.ts'}: ${unmapped.join(', ')}`,
    );
  const { counted, lanes, notRun } = scenariosByFile(ctx, files);
  // By name, summed: two folders may each hold a feature of one name.
  const counts = {};
  for (const [file, count] of counted)
    counts[featureName(file)] = (counts[featureName(file)] ?? 0) + count;
  const member = suiteRule(ctx, files, lanes);
  const suite = counted
    .filter(([file]) => member(file))
    .reduce((sum, [, count]) => sum + count, 0);
  return { counts, suite, notRun };
}
