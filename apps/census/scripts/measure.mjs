#!/usr/bin/env node
// `pnpm census:measure`: measure the repository and write the two files census is
// built from, apps/census/measurement.json and apps/census/history.json.
//
// A person runs it, before a planning session or after a wave, and commits what
// it writes in its own pull request. It is never in `pnpm gate`, the pre-push hook
// or a release: it runs every workspace's suite, a Storybook build and fallow,
// which takes minutes. Everything it decides lives in `lib/`, unit-tested; this
// file and its stages, `measure/`, only spawn, read and write. `main()` puts the
// stages in order, handing each the `ctx` that `target()` read once
// (measure/target.mjs); importing this file runs nothing.
//
// It refuses a dirty tree (the measurement names a commit, and a dirty tree is not
// that commit) unless `--allow-dirty` is passed, and it writes nothing when either
// file fails validation: it prints every failing path and exits 1.
//
// Each app with a serve entry is also read in a browser, as published and as built
// here, for how much its pages shift (scripts/layout-shift-stage.mjs). That stage
// spawns its measurer and waits for it: this file stays synchronous.
//
// `--root <checkout> --out <dir>` measures ANOTHER checkout with this code: a
// repository seeded from this one, which carries a `census.config.json` at its
// root (lib/config.ts) and none of census. Both files, a copy of the config, its
// look (`look/`: tokens, faces and woff2, lib/look.ts) and the scratch directory
// then go under `<dir>`, and nothing is written inside the
// checkout that git would report. Its suites run under whatever Node is first on
// PATH, so the caller puts the checkout's own there. Before a workspace's suite,
// it runs through turbo the tasks the checkout's `test` task depends on there
// (lib/collect/prerequisites.ts); one that fails leaves that workspace's code
// unmeasured, naming it, and the rest of the measurement goes on.
//
// A checkout with no `census.config.json`, or one that leaves fields out, has its
// config discovered from its tracked files (lib/detect.ts): its apps from the
// workspaces with a framework, each `.feature` attributed to the app that holds
// it or that its folder or name says, every field the file states laid over that
// whole. A feature no rule attributes counts in the suite, is credited to no app
// and is named in the log. The config the run used is the one written under
// `<dir>`, so a person can copy it back as the checkout's own.
//
// `--config <discovery.json> --level <1-4>`, beside `--root` and `--out`, is audit
// mode: it measures a repository this one does not own, from the discovery
// `census:discover` wrote about it (lib/discover.ts) rather than a
// `census.config.json` (lib/config.ts, `configFromDiscovery`). The level decides
// which stages run (lib/stages.ts). Level 1 runs nothing of the repository: no
// install, no suite, no Storybook build, only git and the pinned tools reading
// its files, fallow through npx and the Python ones through uvx. Code and Visual
// are unmeasured, the routes' loading, error and not-found states are still read
// from file names, Acceptance counts the discovered suite, and the discovery is
// written beside the measurement.
// fallow reads only JavaScript and TypeScript, and runs only when a workspace is
// either; a Python workspace's Health is read by radon, complexipy and vulture,
// pinned through uvx (lib/collect/python-health.ts), each run once from the
// scratch directory over the absolute paths of the Python workspaces' tracked
// files. With no uvx, the Python workspaces are unmeasured and the rest goes on.
// `--level 2` runs the repository's vitest suites, so on the host it measures
// nothing itself: it starts the audit container (measure/audit-container.mjs,
// lib/audit-container.ts), which installs the checkout's copy behind a proxy
// that reaches the package registry alone, then runs this file inside it, with
// no network: the suites with coverage, then fallow over the merged map. With no
// Docker it exits 2. What level 2 cannot measure is unmeasured with its reason,
// never a zero: a workspace whose runner is not vitest, an install that failed,
// a suite that ran past its timeout or wrote no report. Python workspaces' tests
// are left as level 1 leaves them, and their Health is unmeasured: the image
// holds no uvx. Levels 3 and 4 are refused, exiting 2.
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { acceptedField } from '../lib/accepted-couplings.ts';
import { historyPoint, withPoint } from '../lib/assemble.ts';
import { conventionLoads, withoutConventionLoads } from '../lib/collect/conventions.ts';
import { deadCode } from '../lib/collect/dead-code.ts';
import { generatedFiles, withoutGenerated } from '../lib/collect/generated.ts';
import { repositoryHealth } from '../lib/collect/health.ts';
import { withoutWorkspaces } from '../lib/collect/left-out.ts';
import { withPythonFindings, withPythonHealth } from '../lib/collect/python-health.ts';
import { driftedStories } from '../lib/collect/tiles.ts';
import { acceptanceLeftToParent } from '../lib/core-packages.ts';
import { deriveGaps } from '../lib/gaps.ts';
import { layoutShiftStage } from './layout-shift-stage.mjs';
import { acceptanceInputs } from './measure/acceptance.mjs';
import { measureInContainer } from './measure/audit-container.mjs';
import { measureWorkspaces } from './measure/dimensions.mjs';
import { FALLOW_VERSION, acceptedReports, fallowReports } from './measure/fallow.mjs';
import { fail, log, readJson } from './measure/io.mjs';
import { readCommitted, report, write } from './measure/output.mjs';
import { PYTHON_TOOLS, pythonReports } from './measure/python.mjs';
import {
  mergeCoverage,
  processRuns,
  runPrerequisites,
  runSuites,
  vitestKinds,
} from './measure/suites.mjs';
import { target } from './measure/target.mjs';
import { suiteVisits } from './measure/visits.mjs';
import {
  NO_SOURCES,
  boardInputs,
  storybookStories,
  tileScores,
  visualSources,
} from './measure/visual-sources.mjs';
import { isPython, measurable, storybookManifest } from './measure/workspaces.mjs';

/** The installed version of a package, read from the first of `froms` that depends on it. */
function versionOf(ctx, pkg, froms) {
  const manifest = froms
    .map((from) => join(ctx.root, from, 'node_modules', pkg, 'package.json'))
    .find((file) => existsSync(file));
  if (!manifest) fail(`${pkg} is installed in none of: ${froms.join(', ')}`);
  return readJson(manifest).version;
}

function refuseDirtyTree(ctx) {
  if (process.argv.includes('--allow-dirty')) return;
  const dirty = ctx.git(
    'status',
    '--porcelain',
    '--',
    '.',
    ':!apps/census/measurement.json',
    ':!apps/census/history.json',
  );
  if (dirty)
    fail(
      `the tree is dirty, so HEAD is not what would be measured (pass --allow-dirty to measure anyway):\n${dirty}`,
    );
}

/** The vitest a level-2 audit's suites ran, as its install laid it out; nothing when none ran. */
function auditedVitest(ctx, list, runs) {
  if (runs.size === 0) return {};
  const manifest = ['.', ...list.map((ws) => ws.path)]
    .map((from) => join(ctx.root, from, 'node_modules', 'vitest', 'package.json'))
    .find((file) => existsSync(file));
  return manifest ? { vitest: readJson(manifest).version } : {};
}

/**
 * The tools' versions: this repository names its fallow, another checkout has its
 * own installed. An audit runs the fallow named above, and at level 2 the vitest
 * its own install brought.
 */
function toolVersions(ctx, list, python, runs) {
  if (ctx.discovery)
    return {
      ...auditedVitest(ctx, list, runs),
      ...(list.some((ws) => !isPython(ws)) ? { fallow: FALLOW_VERSION } : {}),
      ...(python?.reports === undefined ? {} : PYTHON_TOOLS),
      node: process.versions.node,
    };
  const anywhere = list.map((ws) => ws.path);
  return {
    vitest: versionOf(ctx, 'vitest', ['apps/census', ...anywhere]),
    fallow: ctx.elsewhere ? versionOf(ctx, 'fallow', ['.']) : FALLOW_VERSION,
    ...(ctx.config.storybook === null
      ? {}
      : { storybook: versionOf(ctx, 'storybook', [ctx.config.storybook]) }),
    node: process.versions.node,
  };
}

/** An audit's level and what its discovery said; nothing outside audit mode. */
const auditFields = (ctx, generated) =>
  ctx.discovery
    ? {
        level: ctx.level,
        audit: {
          repo: ctx.discovery.repo,
          commit: ctx.discovery.commit,
          missing: ctx.discovery.missing,
          generated: { files: generated.files.size, lines: generated.lines },
        },
      }
    : {};

/** What the audit gap kinds read; without a level, deriveGaps files none of them. */
const auditGaps = (ctx, reports) => ({
  level: ctx.discovery ? ctx.level : undefined,
  reports,
  suite: ctx.discovery?.acceptance.kind !== 'none',
});

/** Outside an audit, nothing is set aside as generated. */
const NO_GENERATED = { files: new Set(), lines: 0 };

/** What a run whose level leaves the layout shift stage out has of it. */
const NO_SHIFTS = { shifts: new Map() };

export function main() {
  const ctx = target();
  refuseDirtyTree(ctx);
  // Level 2 asked for on the host: the audit container measures, never this process.
  if (ctx.container) return measureInContainer(ctx);
  rmSync(ctx.out, { recursive: true, force: true });
  mkdirSync(ctx.out, { recursive: true });
  const { list, leftOut } = measurable(ctx);
  const acceptance = acceptanceInputs(ctx);
  const blocked = ctx.stages.prerequisites ? runPrerequisites(ctx, list) : new Map();
  const runs = ctx.stages.suites ? runSuites(ctx, list, blocked, leftOut) : new Map();
  const asProcess = ctx.stages.processRuns ? processRuns(ctx) : new Set();
  const coverage = ctx.stages.fallowCoverage ? mergeCoverage(ctx, runs) : undefined;
  // What a framework or a CLI loads by convention is not dead, though nothing imports it.
  const loads = conventionLoads(ctx.tracked('.'), ctx.readTracked);
  // An audit sets a tool's output aside: nobody can act on it by hand.
  const generated = ctx.discovery
    ? generatedFiles(ctx.tracked('.'), ctx.readTracked)
    : NO_GENERATED;
  const accepted = list.some((ws) => !isPython(ws))
    ? acceptedReports(ctx, fallowReports(ctx, coverage))
    : undefined;
  const reports = accepted
    ? withoutGenerated(
        withoutConventionLoads(withoutWorkspaces(accepted.reports, leftOut), loads),
        generated,
      )
    : undefined;
  const python = list.some(isPython)
    ? pythonReports(ctx, list, loads, generated)
    : undefined;
  const findings = withPythonFindings(reports, python?.reports);
  // A checkout with no Storybook (`storybook: null`) builds none: its visual is read as level 1's.
  const storybook = ctx.stages.storybook && ctx.config.storybook !== null;
  const before = readCommitted(ctx, 'measurement.json');
  // Before the Storybook build: a build on disk changes what the console draws.
  const layoutShift = ctx.stages.layoutShift
    ? layoutShiftStage({ root: ctx.root, out: ctx.out, config: ctx.config, before, log })
    : NO_SHIFTS;
  const stories = storybook ? storybookStories(ctx) : [];
  const visual = storybook ? visualSources(ctx) : NO_SOURCES;
  const scores = storybook ? tileScores(ctx, visual.baselines) : new Map();
  const sources = { ...visual, drifted: driftedStories(scores) };
  const measured = measureWorkspaces(ctx, list, {
    runs,
    blocked,
    asProcess,
    reports,
    python,
    storybook,
    stories,
    sources,
    boards: storybook ? boardInputs(ctx, stories, leftOut) : null,
    tileScores: scores,
    shifts: layoutShift.shifts,
    acceptance: acceptance.values,
    visits: ctx.stages.routeVisits ? suiteVisits(ctx, list) : {},
  });
  const checkout = { tracked: ctx.tracked('.'), read: ctx.readTracked };
  const audit = auditFields(ctx, generated);
  // The scenario this repository holds for a child's Storybook is not asked of it again.
  const parentScenarios = acceptanceLeftToParent(
    { repo: ctx.config.repo, audit: audit.audit },
    storybookManifest(ctx),
    leftOut,
  );
  const measurement = {
    schema: 1,
    repo: ctx.config.repo,
    commit: ctx.git('rev-parse', 'HEAD'),
    measuredAt: new Date().toISOString(),
    tools: toolVersions(ctx, list, python, runs),
    pyramid: {
      unit: [...runs.values()].reduce((sum, r) => sum + r.tests, 0),
      visual: sources.baselines.length,
      acceptance: acceptance.suite,
      ...vitestKinds(runs),
    },
    health: {
      ...withPythonHealth(
        reports && repositoryHealth(reports, checkout),
        python?.reports,
      ),
      ...acceptedField(accepted?.explained ?? [], leftOut),
      deadCode: deadCode(reports?.dead, python?.reports, checkout),
    },
    workspaces: measured.workspaces,
    ...(leftOut.length > 0 && { leftOut }),
    gaps: deriveGaps(
      measured.workspaces,
      measured.subjects,
      ctx.config,
      auditGaps(ctx, findings),
      parentScenarios,
    ),
    ...audit,
  };
  const overCeiling = findings.complexity.findings.filter((f) => f.cognitive > 20).length;
  const point = historyPoint(
    measurement,
    { dupPct: reports?.health.vital_signs.duplication_pct, overCeiling },
    ctx.config,
  );
  write(ctx, measurement, withPoint(readCommitted(ctx, 'history.json'), point));
  report(measurement, before);
  if (layoutShift.lastLine) log(layoutShift.lastLine);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main();
