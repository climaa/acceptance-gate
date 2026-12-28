/**
 * The run plan of `pnpm census:measure`: which of its stages run at an audit
 * level (CONTEXT.md, _level_). Each stage is something of the measured
 * repository that runs, or a tool reading what one left behind; a stage the
 * plan turns off is skipped, never failed.
 *
 * Level 1 is static: nothing of the repository runs, so every stage is off and
 * fallow, or for Python radon, complexipy and vulture, read its files alone.
 * Level 2 runs the repository's own tests, so a repository census does not own
 * is measured at it only inside the audit container (lib/audit-container.ts):
 * the vitest suites with coverage, what their child processes left, and fallow
 * handed the merged map. Nothing that builds or serves a page runs: no
 * Storybook, no layout shift, no route visits, and no turbo prerequisite.
 * Levels 3 and 4 are not built for an audit yet; the plan refuses them. This
 * repository, measured outside audit mode, is level 4 with every stage on, as
 * every run was before levels.
 */

export interface Stages {
  /** The turbo tasks another checkout's `test` task depends on. */
  prerequisites: boolean;
  /** Every workspace's vitest suite. */
  suites: boolean;
  /** The V8 coverage the suites' child processes left. */
  processRuns: boolean;
  /** The Storybook build, and the stories, tiles and baselines read beside it. */
  storybook: boolean;
  /** Each app with a serve entry, read in a browser as published and as built here. */
  layoutShift: boolean;
  /** The acceptance suite, run for the routes its scenarios open. */
  routeVisits: boolean;
  /** Fallow handed the suites' merged coverage map. */
  fallowCoverage: boolean;
}

export const LEVELS = [1, 2, 3, 4] as const;

const every = (on: boolean): Stages => ({
  prerequisites: on,
  suites: on,
  processRuns: on,
  storybook: on,
  layoutShift: on,
  routeVisits: on,
  fallowCoverage: on,
});

/** Level 2 in audit mode: the tests and the coverage they leave, nothing that serves a page. */
const TESTS_ONLY: Stages = {
  ...every(false),
  suites: true,
  processRuns: true,
  fallowCoverage: true,
};

/** The stages a level runs, or the sentence refusing it. */
export function stagesFor(level: number, audit: boolean): Stages | { refusal: string } {
  if (level === 1) return every(false);
  if (level === 2 && audit) return TESTS_ONLY;
  if (level === 4 && !audit) return every(true);
  return {
    refusal: `level ${level} is not built yet: the audit container runs level 2 alone`,
  };
}

/** Whose checkout census:measure reads: its own, a seeded child's, or an audited one. */
export type Checkout = 'own' | 'elsewhere' | 'audit';

export interface FallowInvocation {
  command: string;
  /** Before fallow's subcommand. */
  prefix: string[];
  /** After every call's own arguments. */
  suffix: string[];
}

/**
 * How census:measure runs fallow. A seeded checkout runs the fallow it pins; this
 * one and an audited one run the version census names, through npx. An audit
 * also passes `--no-cache`: fallow otherwise writes `.fallow/` into the
 * directory it reads, and an audited checkout is left byte for byte as it was,
 * ignored files included. Inside the audit container (`where`) there is no
 * network for npx: the image installed that version, and it runs as it is.
 */
export function fallowInvocation(
  checkout: Checkout,
  version: string,
  where: 'host' | 'container' = 'host',
): FallowInvocation {
  if (checkout === 'elsewhere')
    return { command: 'pnpm', prefix: ['exec', 'fallow'], suffix: [] };
  if (where === 'container')
    return { command: 'fallow', prefix: [], suffix: ['--no-cache'] };
  return {
    command: 'npx',
    prefix: ['-y', `fallow@${version}`],
    suffix: checkout === 'audit' ? ['--no-cache'] : [],
  };
}

/**
 * The `--group-by` modes census asks fallow's health score for. fallow refuses
 * `package` on a repository with no workspace packages, so an audited
 * single-package repository is scored by directory alone; its one workspace, the
 * root, takes the repository's own score (lib/collect/health.ts).
 */
export function fallowGroupings(
  checkout: Checkout,
  monorepo: boolean,
): ('directory' | 'package')[] {
  return checkout === 'audit' && !monorepo ? ['directory'] : ['directory', 'package'];
}

/** How census:measure runs one of the Python tools. */
export interface PythonToolInvocation {
  command: 'uvx';
  /** Before the tool's own arguments. */
  prefix: string[];
}

/**
 * How census:measure runs radon, complexipy or vulture: the version census names,
 * through uvx, as fallow is through npx. uvx builds the tool an environment of its
 * own, so nothing is installed into the measured repository, none of its own
 * Python runs and no virtualenv of its is read. `--no-config` keeps uv from
 * reading a `uv.toml` or `[tool.uv]` it finds, so an audited repository cannot
 * choose the index the tool comes from.
 */
export function pythonToolInvocation(
  tool: string,
  version: string,
): PythonToolInvocation {
  return {
    command: 'uvx',
    prefix: ['--no-config', '--from', `${tool}==${version}`, tool],
  };
}
