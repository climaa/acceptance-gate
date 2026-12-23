import { describe, expect, it } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { resolveChecks } from '../gate/resolve-checks.mjs';

/**
 * A repository's gate is the shared checks it takes and its own. The list is read as
 * the gate loads, and a list that leaves something unsaid stops it there: a gate that
 * runs fewer checks than its author thinks is green for the wrong reason.
 */
const SHARED = [
  { name: 'lint', job: 'checks', command: 'lint', tier: 'fast', why: 'l' },
  { name: 'e2e', job: 'own', command: 'e2e', tier: 'fast', why: 'e' },
  { name: 'shots', job: 'own', command: 'shots', tier: 'full', why: 's' },
];

const resolve = (project: object) =>
  resolveChecks(SHARED, {
    entries: ['lint', 'e2e', 'shots'],
    omitted: {},
    tiers: ['fast', 'full'],
    ...project,
  });

describe('resolveChecks', () => {
  it('takes the shared checks by name, in the order the project gives', () => {
    // Arrange
    const entries = ['shots', 'lint', 'e2e'];

    // Act
    const checks = resolve({ entries });

    // Assert
    expect(checks).toEqual([SHARED[2], SHARED[0], SHARED[1]]);
  });

  it('replaces only the fields a project states for a shared check', () => {
    // Arrange
    const entries = ['lint', { shared: 'e2e', command: 'e2e:web' }, 'shots'];

    // Act
    const checks = resolve({ entries });

    // Assert
    expect(checks[1]).toEqual({ ...SHARED[1], command: 'e2e:web' });
  });

  it('keeps a check of the project’s own whole', () => {
    // Arrange
    const own = { name: 'py', job: 'own', command: 'pytest', tier: 'fast', why: 'p' };

    // Act
    const checks = resolve({ entries: ['lint', own, 'e2e', 'shots'] });

    // Assert
    expect(checks[1]).toEqual(own);
  });

  it('leaves out a shared check the project omits with a reason', () => {
    // Arrange
    const project = { entries: ['lint', 'e2e'], omitted: { shots: 'no corpus yet' } };

    // Act
    const names = resolve(project).map((check: { name: string }) => check.name);

    // Assert
    expect(names).toEqual(['lint', 'e2e']);
  });

  it.each([
    {
      name: 'a shared check nobody mentions',
      project: { entries: ['lint', 'e2e'] },
      says: 'shots is neither listed nor omitted with a reason',
    },
    {
      name: 'an omission with no reason',
      project: { entries: ['lint', 'e2e'], omitted: { shots: ' ' } },
      says: 'shots is neither listed nor omitted with a reason',
    },
    {
      name: 'a name no shared check has',
      project: { entries: ['lint', 'e2e', 'shots', 'lnit'] },
      says: 'lnit is not a shared check',
    },
    {
      name: 'a check listed twice',
      project: { entries: ['lint', 'e2e', 'shots', 'lint'] },
      says: 'lint is listed twice',
    },
    {
      name: 'an own check under a shared name',
      project: { entries: [{ ...SHARED[0], command: 'x' }, 'e2e', 'shots'] },
      says: 'lint is a shared check, so it is not one of its own',
    },
    {
      name: 'a check both listed and omitted',
      project: { omitted: { lint: 'why' } },
      says: 'lint is omitted but listed',
    },
    {
      name: 'an omission of nothing',
      project: { omitted: { bench: 'why' } },
      says: 'bench is omitted but unknown',
    },
    {
      name: 'a tier the project does not have',
      project: { tiers: ['fast'] },
      says: 'shots is in the full tier, which does not exist',
    },
  ])('refuses $name', ({ project, says }) => {
    // Arrange
    const load = () => resolve(project);

    // Act & Assert
    expect(load).toThrow(`scripts/gate/project.mjs: ${says}`);
  });
});
