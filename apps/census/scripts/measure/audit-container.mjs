// Level 2 on the host: nothing of the audited repository runs here. The run only
// spawns `docker`: it builds the audit image (apps/census/Dockerfile, on
// Sandcastle's, from Docker's cache when nothing changed), then runs the three
// phases lib/audit-container.ts plans, each in a container of its own: prepare
// copies the read-only checkout into a volume, install runs the package manager
// behind the registry proxy, and measure runs census itself in the copy, offline,
// writing measurement.json and history.json into --out. Whatever the phases did,
// the proxy, its network and the volume are removed before the run exits.
//
// An install that fails is not the run's failure: the measure phase is told why,
// and every suite it would have run is unmeasured with that sentence. A prepare or
// a measure that fails is, and the run exits 1 naming it. With no Docker, the run
// exits 2 before anything starts.
//
// The measure phase writes into --out as the image's user, UID 1000: Docker
// Desktop maps that onto the owner, but on a Linux host --out must be writable
// by UID 1000.
//
// A run stopped by a signal can leave its proxy, network and volume behind; each
// is named `census-audit-<pid>-<time>…`, so `docker ps -a`, `docker network ls`
// and `docker volume ls` filtered on `census-audit` find them.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { basename } from 'node:path';

import {
  AUDIT_IMAGE,
  buildPlan,
  cleanupPlans,
  installCommand,
  installFailure,
  installPlan,
  measurePlan,
  networkPlan,
  phaseOutcome,
  preparePlan,
  proxyPlans,
  runsAnySuite,
  sandcastleImage,
} from '../../lib/audit-container.ts';
import { FALLOW_VERSION } from './fallow.mjs';
import { fail, log, spawn } from './io.mjs';

/** A short `docker` call, its output kept. */
const docker = (ctx, args) => spawn(ctx, 'docker', args, ctx.here);

/** A long `docker` call, its output shown as it comes: a build or a phase. */
const live = (ctx, args) =>
  spawnSync('docker', args, { cwd: ctx.here, stdio: ['ignore', 'inherit', 'inherit'] });

/** How a phase that did not pass ended, for the sentence that names it. */
const ended = (status) =>
  phaseOutcome(status) === 'timed out' ? 'ran past its timeout' : `exited ${status}`;

function requireDocker(ctx) {
  const result = docker(ctx, ['version', '--format', '{{.Server.Version}}']);
  if (!result.error && result.status === 0) return;
  const why = result.error?.message ?? (result.stderr || '').trim().split('\n').at(-1);
  fail(
    `level 2 runs the audited repository only inside a container, and Docker is not available here (${why}): nothing was run`,
    2,
  );
}

/** The audit image, on Sandcastle's; or exit 2 when that one is not on this machine. */
function buildImage(ctx) {
  const base = sandcastleImage(basename(ctx.here));
  if (docker(ctx, ['image', 'inspect', base]).status !== 0)
    fail(
      `the audit image is built on Sandcastle's, ${base}, which this machine does not have: a Sandcastle run builds it`,
      2,
    );
  log(`building ${AUDIT_IMAGE} on ${base}`);
  const built = live(ctx, buildPlan(base, FALLOW_VERSION, ctx.here));
  if (built.status !== 0) fail(`the audit image's build ${ended(built.status)}`);
}

const auditRun = (ctx) => ({
  id: `census-audit-${process.pid}-${Date.now()}`,
  image: AUDIT_IMAGE,
  checkout: ctx.root,
  out: ctx.data,
  discovery: ctx.discoveryFile,
  packageManager: ctx.discovery.packageManager?.name ?? null,
});

/** The install behind the proxy: why it left the suites unrun, or `null` when it passed. */
function install(ctx, run) {
  const plan = installPlan(run);
  if (plan === null) return installFailure(run.packageManager, null);
  for (const args of [networkPlan(run), ...proxyPlans(run)]) {
    const result = docker(ctx, args);
    if (result.status !== 0)
      return `The registry proxy did not start: docker ${args.slice(0, 2).join(' ')} exited ${result.status}`;
  }
  log(
    `install: ${installCommand(run.packageManager).join(' ')}, through the registry proxy`,
  );
  return installFailure(run.packageManager, live(ctx, plan).status);
}

/** The three phases in order: what made the run fail, or `undefined`. */
function phases(ctx, run) {
  log(`prepare: copying ${ctx.root}, read-only, into the container`);
  const prepared = live(ctx, preparePlan(run)).status;
  if (prepared !== 0) return `copying the checkout into the container ${ended(prepared)}`;
  const failure = runsAnySuite(ctx.discovery.tests) ? install(ctx, run) : null;
  if (failure) log(`install: ${failure}; its suites are left unmeasured`);
  log('measure: census in the container, with no network');
  const measured = live(ctx, measurePlan(run, failure)).status;
  return measured === 0 ? undefined : `the measure phase ${ended(measured)}`;
}

/** Measure the audited checkout at level 2, inside the audit container. */
export function measureInContainer(ctx) {
  requireDocker(ctx);
  buildImage(ctx);
  // A bind mount needs its source: the measure phase writes here.
  mkdirSync(ctx.data, { recursive: true });
  const run = auditRun(ctx);
  let failure;
  try {
    failure = phases(ctx, run);
  } finally {
    for (const args of cleanupPlans(run)) docker(ctx, args);
  }
  if (failure) fail(failure);
  log(`level 2 measured in the container: ${ctx.data}`);
}
