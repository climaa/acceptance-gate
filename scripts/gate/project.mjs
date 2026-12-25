// @ts-check
//
// What this repository tells the shared scripts about itself. `scripts/` is core:
// every repository of the family keeps the same copy, and this is the one file of the
// gate that is each repository's own. A value belongs here only when two repositories
// answer it differently.

/**
 * The tiers, weakest first. Each runs its own checks and every weaker tier's, and a
 * receipt from a stronger one answers for a weaker one. The first runs on every push.
 *
 * @type {readonly string[]}
 */
export const TIERS = ['fast', 'full'];

/**
 * The gate's checks, in the order they run: a shared check by its name, a shared one
 * with fields replaced (`{ shared: 'test', command: … }`), or one of this
 * repository's own, whole.
 *
 * @type {readonly import('./resolve-checks.mjs').Entry[]}
 */
export const GATE_CHECKS = [
  'lint',
  'typecheck',
  'build',
  'test',
  'format',
  'health',
  'boards',
  'sandcastle',
  'crap',
  {
    // What a push and a pull request run of the acceptance suite: the scenarios
    // tagged `@smoke`, the critical path of each app (`playwright.smoke.config.ts`).
    // It keeps the shared check's name, which the Sandcastle sandbox skips by.
    shared: 'e2e',
    command: 'pnpm turbo run e2e:smoke',
    why: 'The smoke lane of the Gherkin acceptance suite: what must never reach main broken.',
  },
  {
    // Every scenario. The stronger tier's: it runs each night on the owner's
    // machine and before a release, never on a push.
    name: 'e2e-regression',
    job: 'own',
    command: 'pnpm turbo run e2e',
    setup: 'pnpm --filter @gate/e2e exec playwright install chromium',
    tier: 'full',
    why: 'The whole Gherkin acceptance suite — product requirements, not style.',
    notInCi:
      'A pull request runs the smoke lane; the whole suite runs each night and before a release.',
  },
  'visual-diff',
];

/** The shared checks this repository does not run, each with why.
 *  @type {Readonly<Record<string, string>>} */
export const OMITTED = {
  'core-lock':
    'The core is written here, so there is no copy to hold. A lock here would also conflict in every two open pull requests that touch the core.',
};

/**
 * What `pr.yml` is: `matrix`, a job per check restated by hand, or `gate`, one job
 * that runs `pnpm gate`. `gate-workflow.test.ts` holds it to that.
 *
 * @type {'matrix' | 'gate'}
 */
export const WORKFLOW = 'matrix';

/** Variables every check runs with, unless the environment already sets them.
 *  @type {Readonly<Record<string, string>>} */
export const CHECK_ENV = {};

/** The directories whose children are workspaces, as `pnpm-workspace.yaml` globs them.
 *  @type {readonly string[]} */
export const WORKSPACE_PARENTS = ['apps', 'packages'];

/** The turbo tasks that build every Storybook the differ reads.
 *  @type {readonly string[]} */
export const STORYBOOK_BUILDS = ['@gate/storybook#build'];
