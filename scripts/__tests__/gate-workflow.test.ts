import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as manifest from '../gate/manifest.mjs';

/**
 * The gate is written twice: `scripts/gate/manifest.mjs`, which the pre-push hook
 * runs, and `.github/workflows/pr.yml`, by hand. Nothing generates one from the
 * other, so this holds them together: a check, a command or an order that changes
 * in one alone is a sentence here. Where CI differs on purpose the manifest says
 * so, as `ciCommand` or `ciSetup`. A job may run more steps than its check has.
 */
interface Stated {
  run: string;
  why: string;
}

interface Check {
  name: string;
  job: 'checks' | 'own';
  command: string;
  setup?: string;
  ciCommand?: Stated;
  ciSetup?: Stated;
}

interface Leg {
  name: string;
  run: string;
}

interface Job {
  needs?: string[];
  steps: { run?: string }[];
  strategy?: { matrix: { include: Leg[] } };
}

type Jobs = Record<string, Job>;

const CHECKS: readonly Check[] = manifest.CHECKS;
const OWN = CHECKS.filter((check) => check.job === 'own');
const MATRIX: readonly Leg[] = manifest.checksMatrix();
const AGGREGATOR = 'gate';
const INFORMATIONAL = 'visual-diff';

const readJobs = (): Jobs =>
  parse(readFileSync(resolve(__dirname, '../../.github/workflows/pr.yml'), 'utf8')).jobs;

const quote = (items: readonly string[]) =>
  items.map((item) => `\`${item}\``).join(', ') || 'nothing';

const leg = (entry: Leg | undefined) =>
  entry === undefined ? 'nothing' : `${entry.name} as \`${entry.run}\``;

/** One sentence per place where the two lists of the `checks` matrix part. */
function matrixDrift(jobs: Jobs, matrix: readonly Leg[]): string[] {
  const legs = jobs.checks?.strategy?.matrix.include ?? [];
  const length = Math.max(legs.length, matrix.length);

  return Array.from({ length }, (_, at) => [leg(matrix[at]), leg(legs[at])] as const)
    .map(([ours, theirs], at) => ({ ours, theirs, at }))
    .filter(({ ours, theirs }) => ours !== theirs)
    .map(
      ({ ours, theirs, at }) =>
        `checks leg ${at + 1}: the manifest has ${ours} and pr.yml has ${theirs}`,
    );
}

/** What CI has to run for a check with a job of its own, in order. */
function stepsFor({ command, setup, ciCommand, ciSetup }: Check): string[] {
  const before = ciSetup?.run ?? setup;
  const parts = (ciCommand?.run ?? command).split('&&').map((part) => part.trim());

  return before === undefined ? parts : [before, ...parts];
}

/** Is every one of `wanted` in `steps`, in that order, whatever stands between? */
function inOrder(wanted: readonly string[], steps: readonly string[]): boolean {
  let from = 0;

  return wanted.every((step) => {
    const at = steps.indexOf(step, from);
    from = at + 1;

    return at !== -1;
  });
}

/** One sentence per `own` check whose job is missing or runs something else. */
function ownDrift(jobs: Jobs, checks: readonly Check[]): string[] {
  return checks.flatMap((check) => {
    const wanted = stepsFor(check);
    const steps = (jobs[check.name]?.steps ?? []).flatMap(({ run }) =>
      run === undefined ? [] : [run.trim()],
    );

    return inOrder(wanted, steps)
      ? []
      : [
          `${check.name}: the manifest has ${quote(wanted)} in that order and pr.yml's job has ${quote(steps)}`,
        ];
  });
}

/** One sentence for the jobs, one for what `gate` waits on. */
function jobsDrift(jobs: Jobs, checks: readonly Check[]): string[] {
  const wanted = ['checks', ...checks.map(({ name }) => name), AGGREGATOR].sort();
  const found = Object.keys(jobs).sort();
  const needed = wanted.filter((name) => name !== AGGREGATOR && name !== INFORMATIONAL);
  const needs = [...(jobs[AGGREGATOR]?.needs ?? [])].sort();

  return [
    { what: 'jobs', ours: quote(wanted), theirs: quote(found) },
    { what: 'gate.needs', ours: quote(needed), theirs: quote(needs) },
  ]
    .filter(({ ours, theirs }) => ours !== theirs)
    .map(
      ({ what, ours, theirs }) =>
        `${what}: the manifest asks for ${ours} and pr.yml has ${theirs}`,
    );
}

describe('pr.yml against the gate manifest', () => {
  it('runs the checks matrix the manifest lists, name and command, in order', () => {
    // Arrange
    const jobs = readJobs();

    // Act
    const drift = matrixDrift(jobs, MATRIX);

    // Assert
    expect(drift).toEqual([]);
  });

  it.each(OWN)('runs $name in a job of its own, its steps in order', (check) => {
    // Arrange
    const jobs = readJobs();

    // Act
    const drift = ownDrift(jobs, [check]);

    // Assert
    expect(drift).toEqual([]);
  });

  it('has no other job, and gate waits for all of them but visual-diff', () => {
    // Arrange
    const jobs = readJobs();

    // Act
    const drift = jobsDrift(jobs, OWN);

    // Assert
    expect(drift).toEqual([]);
  });
});

/** A gate of two legs and two jobs, so a real check added later moves none of this. */
describe('a list edited alone', () => {
  const matrix: Leg[] = [
    { name: 'lint', run: 'pnpm lint' },
    { name: 'test', run: 'pnpm test' },
  ];
  const own: Check[] = [
    { name: 'types', job: 'own', command: 'pnpm types && pnpm suite' },
    { name: 'visual-diff', job: 'own', command: 'pnpm shots' },
  ];
  const workflow = (): Jobs => ({
    checks: { steps: [], strategy: { matrix: { include: [...matrix] } } },
    types: { steps: [{ run: 'pnpm types' }, {}, { run: 'pnpm suite\n' }] },
    'visual-diff': { steps: [{ run: 'pnpm shots' }] },
    gate: { needs: ['checks', 'types'], steps: [] },
  });

  it('says nothing while the two agree', () => {
    // Arrange
    const jobs = workflow();

    // Act
    const drift = [
      ...matrixDrift(jobs, matrix),
      ...ownDrift(jobs, own),
      ...jobsDrift(jobs, own),
    ];

    // Assert
    expect(drift).toEqual([]);
  });

  it('names a leg whose command changed, with both commands', () => {
    // Arrange
    const jobs = workflow();
    jobs.checks!.strategy!.matrix.include[0] = { name: 'lint', run: 'eslint .' };

    // Act
    const drift = matrixDrift(jobs, matrix);

    // Assert
    expect(drift).toEqual([
      'checks leg 1: the manifest has lint as `pnpm lint` and pr.yml has lint as `eslint .`',
    ]);
  });

  it('names a leg only the manifest has', () => {
    // Arrange
    const jobs = workflow();
    jobs.checks!.strategy!.matrix.include.pop();

    // Act
    const drift = matrixDrift(jobs, matrix);

    // Assert
    expect(drift).toEqual([
      'checks leg 2: the manifest has test as `pnpm test` and pr.yml has nothing',
    ]);
  });

  it('names a check whose steps run in another order', () => {
    // Arrange
    const jobs = workflow();
    jobs.types!.steps.reverse();

    // Act
    const drift = ownDrift(jobs, own);

    // Assert
    expect(drift).toEqual([
      "types: the manifest has `pnpm types`, `pnpm suite` in that order and pr.yml's job has `pnpm suite`, `pnpm types`",
    ]);
  });

  it('names a check gate stopped waiting for', () => {
    // Arrange
    const jobs = workflow();
    jobs.gate!.needs = ['checks'];

    // Act
    const drift = jobsDrift(jobs, own);

    // Assert
    expect(drift).toEqual([
      'gate.needs: the manifest asks for `checks`, `types` and pr.yml has `checks`',
    ]);
  });

  it('names a job only the workflow has', () => {
    // Arrange
    const jobs = workflow();
    jobs.extra = { steps: [] };

    // Act
    const drift = jobsDrift(jobs, own);

    // Assert
    expect(drift).toEqual([
      'jobs: the manifest asks for `checks`, `gate`, `types`, `visual-diff` and pr.yml has `checks`, `extra`, `gate`, `types`, `visual-diff`',
    ]);
  });
});
