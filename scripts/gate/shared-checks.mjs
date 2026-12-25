// @ts-check
//
// The checks every repository of the family can run, in the order this one runs
// them. `project.mjs` says which of them a repository takes and adds its own;
// `manifest.mjs` puts the two together. A command here names this repository's
// package scope, the one thing a child's copy of this file changes.

/**
 * What CI runs instead of the local gate, and why the two differ.
 *
 * @typedef {{ run: string, why: string }} CiDifference
 */

/**
 * @typedef {object} Check
 * @property {string} name        Stable id. Appears in CI as the job leg name.
 * @property {string} command     Run through the repo's package manager, from `cwd`.
 * @property {string} tier
 *   The weakest tier that runs it, one of `project.mjs`'s `TIERS`. `fast` runs on
 *   every push. `full` is opt-in — see the tier note below.
 * @property {string} [cwd]       Repo-relative. Defaults to the repo root.
 * @property {string} [setup]     Run once before `command`, for a check that needs it.
 * @property {CiDifference} [ciCommand]  `pr.yml`'s command, where it is not `command`.
 *   Read by `checksMatrix` and the workflow test, never by `run.mjs`.
 * @property {CiDifference} [ciSetup]    The same, for `setup`.
 * @property {'checks' | 'own'} job
 *   Which CI job runs it. `checks` legs share one matrix because their steps are
 *   byte-identical; `own` is for a check needing something of its own — a
 *   Playwright browser, a Docker daemon, a working directory — which a shared
 *   matrix leg cannot express.
 * @property {string} [notInCi]  Why no job of `pr.yml` runs it, for a check none does.
 * @property {boolean} [needsDocker]
 * @property {string} why         Why this check exists, for whoever it fails on.
 */

/**
 * Tiers, and why `visual-diff` is not in `fast`.
 *
 * It is the longest check here by a wide margin and it needs Docker up. A
 * pre-push hook that costs five minutes and fails when Docker is down is a
 * hook people pass `--no-verify` to, and a bypassed hook protects nothing. It
 * stays a deliberate `pnpm gate --tier full`, run before a change to
 * `packages/ui` or the baselines is merged.
 *
 * @type {readonly Check[]}
 */
export const SHARED_CHECKS = [
  {
    name: 'lint',
    job: 'checks',
    command: 'pnpm turbo run lint',
    tier: 'fast',
    why: 'ESLint, per workspace. Warnings are errors here.',
  },
  {
    name: 'typecheck',
    job: 'checks',
    command: 'pnpm turbo run typecheck',
    tier: 'fast',
    why: 'TypeScript strict, per workspace.',
  },
  {
    name: 'build',
    job: 'checks',
    command: 'pnpm turbo run build',
    tier: 'fast',
    why: 'A build failure is the one thing no other check catches.',
  },
  {
    // Half the logical processors rather than turbo's flat 10. Each workspace's
    // vitest spreads its own workers over every core, so eight suites at once
    // oversubscribe the machine and a cold-starting test outlasts its timeout
    // (vitest.shared.mjs). Measured on 12 cores, 8 GiB: 52 s at 10, 51 s at
    // 50%; visual-diff-ui is the critical path either way. A TURBO_CONCURRENCY
    // already set (the Sandcastle sandbox's own bound) wins, because the flag
    // would otherwise override it.
    name: 'test',
    job: 'checks',
    command: 'pnpm turbo run test --concurrency=${TURBO_CONCURRENCY:-50%}',
    ciCommand: {
      run: 'pnpm turbo run test',
      why: 'A runner holds one leg alone; the bound is for a machine that runs several suites at once.',
    },
    tier: 'fast',
    why: 'Unit and component suites, per workspace.',
  },
  {
    name: 'format',
    job: 'checks',
    command: 'pnpm format:check',
    tier: 'fast',
    why: 'Prettier over the whole repo, docs and .mts included.',
  },
  {
    name: 'health',
    job: 'checks',
    command: 'pnpm health:check',
    tier: 'fast',
    why: 'Cognitive-complexity ceiling of 20 per function, plus .sandcastle/; no Vitest skip/only.',
  },
  {
    name: 'core-lock',
    job: 'checks',
    command: 'node scripts/gate/core-lock.mjs',
    tier: 'fast',
    why: 'A core file is a copy: one edited here is lost at the next port, or stops it. The parent has no lock and omits this.',
  },
  {
    name: 'boards',
    job: 'checks',
    command: 'pnpm turbo run boards:check',
    tier: 'fast',
    why: 'Every planned story has its tile on its tier board, and every board PNG its scale.',
  },
  {
    name: 'sandcastle',
    job: 'own',
    command: 'pnpm typecheck:sandcastle && pnpm test:sandcastle',
    tier: 'fast',
    why: 'The orchestrator is not a turbo workspace, so turbo never sees it.',
  },
  {
    // After `test` and `sandcastle`, and it has to stay there: it scores the
    // coverage maps those two checks just wrote, so the local gate pays for one
    // merge and one fallow run, never a second test run. No `setup` for that
    // reason, since `run.mjs` runs a setup locally too. In CI the `crap` job is
    // alone on its runner, so it runs both suites as steps of its own first
    // (pr.yml). No map, or a map fallow cannot read, fails the check loud.
    name: 'crap',
    job: 'own',
    command: 'node scripts/crap-gate.mjs',
    tier: 'fast',
    why: 'CRAP 30 per function: a function new to it, or above its frozen value, needs tests first and extraction second.',
  },
  {
    // Bare `turbo`, with no `dotenv -e .env -o --` in front of it. The root's
    // `dev`/`build`/`test` scripts all load `.env`, and `.env` is gitignored —
    // so a gate that read it would pass or fail on a file no reviewer sees, and
    // would answer differently on every machine. Keeping the gate env-free puts
    // the obligation on the suite: a page object has to match what the screen
    // composes with the variables unset, which is the shape CI runs in anyway.
    name: 'e2e',
    job: 'own',
    command: 'pnpm turbo run e2e',
    setup: 'pnpm --filter @gate/e2e exec playwright install chromium',
    tier: 'fast',
    why: 'The Gherkin acceptance suite — product requirements, not style.',
  },
  {
    // No `setup`: visual-diff-container.mjs brings the Storybook build up to date
    // itself, through turbo, before it starts the container.
    name: 'visual-diff',
    job: 'own',
    command: 'node scripts/visual-diff-container.mjs check',
    ciCommand: {
      run: 'pnpm visual-diff',
      why: 'The job already runs inside the pinned container, so it calls the differ itself.',
    },
    ciSetup: {
      run: 'pnpm turbo run build --filter=@gate/storybook',
      why: 'The container script, which builds Storybook locally, is not what CI runs.',
    },
    tier: 'full',
    needsDocker: true,
    why: 'Screenshot corpus. Slow and Docker-bound — see the tier note above.',
  },
];
