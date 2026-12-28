import { describe, expect, it } from 'vitest';

import {
  fallowGroupings,
  fallowInvocation,
  pythonToolInvocation,
  stagesFor,
} from '@/lib/stages.ts';

/**
 * The run plan: which of census:measure's stages run at an audit level. Level 1
 * runs nothing of the measured repository; this repository's own run is level 4
 * outside audit mode, every stage on.
 */
describe('stagesFor', () => {
  it.each([true, false])('turns every stage off at level 1 (audit mode %s)', (audit) => {
    // Act
    const plan = stagesFor(1, audit);

    // Assert
    expect(plan).toEqual({
      prerequisites: false,
      suites: false,
      processRuns: false,
      storybook: false,
      layoutShift: false,
      routeVisits: false,
      fallowCoverage: false,
    });
  });

  it('turns every stage on at level 4 outside audit mode, as every run did before levels', () => {
    // Act
    const plan = stagesFor(4, false);

    // Assert
    expect(plan).toEqual({
      prerequisites: true,
      suites: true,
      processRuns: true,
      storybook: true,
      layoutShift: true,
      routeVisits: true,
      fallowCoverage: true,
    });
  });

  it('runs the suites and fallow’s coverage at level 2 in audit mode, and nothing that serves a page', () => {
    // Act
    const plan = stagesFor(2, true);

    // Assert
    expect(plan).toEqual({
      prerequisites: false,
      suites: true,
      processRuns: true,
      storybook: false,
      layoutShift: false,
      routeVisits: false,
      fallowCoverage: true,
    });
  });

  it.each([3, 4])(
    'refuses level %i in audit mode: the container runs level 2 alone',
    (level) => {
      // Act
      const plan = stagesFor(level, true);

      // Assert
      expect(plan).toEqual({
        refusal: `level ${level} is not built yet: the audit container runs level 2 alone`,
      });
    },
  );
});

/**
 * How fallow is run. An audited checkout must be left as it was, ignored files
 * included: without `--no-cache` fallow writes its `.fallow/` cache into it.
 */
describe('fallowInvocation', () => {
  it('runs the named version without a cache on an audited checkout', () => {
    // Act
    const invocation = fallowInvocation('audit', '3.36.0');

    // Assert
    expect(invocation).toEqual({
      command: 'npx',
      prefix: ['-y', 'fallow@3.36.0'],
      suffix: ['--no-cache'],
    });
  });

  it('runs the named version, cache kept, on this checkout', () => {
    // Act
    const invocation = fallowInvocation('own', '3.36.0');

    // Assert
    expect(invocation).toEqual({
      command: 'npx',
      prefix: ['-y', 'fallow@3.36.0'],
      suffix: [],
    });
  });

  it('runs the fallow the audit image installed, without a cache, inside the container', () => {
    // Act
    const invocation = fallowInvocation('audit', '3.36.0', 'container');

    // Assert
    expect(invocation).toEqual({ command: 'fallow', prefix: [], suffix: ['--no-cache'] });
  });

  it("runs a seeded checkout's own pinned fallow", () => {
    // Act
    const invocation = fallowInvocation('elsewhere', '3.36.0');

    // Assert
    expect(invocation).toEqual({
      command: 'pnpm',
      prefix: ['exec', 'fallow'],
      suffix: [],
    });
  });
});

/**
 * Which health groupings fallow is asked for. It refuses `--group-by package` on a
 * repository with no workspace packages, which stopped every single-package audit.
 */
describe('fallowGroupings', () => {
  it('scores an audited single-package repository by directory alone', () => {
    // Act
    const groupings = fallowGroupings('audit', false);

    // Assert
    expect(groupings).toEqual(['directory']);
  });

  it('scores an audited monorepo by directory and by package', () => {
    // Act
    const groupings = fallowGroupings('audit', true);

    // Assert
    expect(groupings).toEqual(['directory', 'package']);
  });

  it.each(['own', 'elsewhere'] as const)(
    'keeps both groupings on a %s checkout',
    (checkout) => {
      // Act
      const groupings = fallowGroupings(checkout, false);

      // Assert
      expect(groupings).toEqual(['directory', 'package']);
    },
  );
});

/**
 * How census:measure runs a Python tool: pinned through uvx, as fallow is through
 * npx, so nothing is installed into the measured repository and none of its own
 * Python runs.
 */
describe('pythonToolInvocation', () => {
  it.each([
    ['radon', '6.0.1'],
    ['complexipy', '9.0.0'],
    ['vulture', '2.16'],
  ])(
    'runs %s at the pinned version through uvx, reading no uv config',
    (tool, version) => {
      // Act
      const invocation = pythonToolInvocation(tool, version);

      // Assert
      expect(invocation).toEqual({
        command: 'uvx',
        prefix: ['--no-config', '--from', `${tool}==${version}`, tool],
      });
    },
  );
});
