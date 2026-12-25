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
    const plan = stagesFor(1, audit);

    expect(plan).toEqual({
      prerequisites: false,
      suites: false,
      processRuns: false,
      storybook: false,
      layoutShift: false,
      fallowCoverage: false,
    });
  });

  it('turns every stage on at level 4 outside audit mode, as every run did before levels', () => {
    const plan = stagesFor(4, false);

    expect(plan).toEqual({
      prerequisites: true,
      suites: true,
      processRuns: true,
      storybook: true,
      layoutShift: true,
      fallowCoverage: true,
    });
  });

  it.each([2, 3])('refuses level %i in audit mode: it needs a container', (level) => {
    const plan = stagesFor(level, true);

    expect(plan).toEqual({
      refusal: `level ${level} runs only inside the audit container, which does not exist yet`,
    });
  });

  it('refuses level 4 in audit mode too: it runs the repository it measures', () => {
    const plan = stagesFor(4, true);

    expect(plan).toEqual({
      refusal: 'level 4 runs only inside the audit container, which does not exist yet',
    });
  });
});

/**
 * How fallow is run. An audited checkout must be left as it was, ignored files
 * included: without `--no-cache` fallow writes its `.fallow/` cache into it.
 */
describe('fallowInvocation', () => {
  it('runs the named version without a cache on an audited checkout', () => {
    const invocation = fallowInvocation('audit', '3.36.0');

    expect(invocation).toEqual({
      command: 'npx',
      prefix: ['-y', 'fallow@3.36.0'],
      suffix: ['--no-cache'],
    });
  });

  it('runs the named version, cache kept, on this checkout', () => {
    const invocation = fallowInvocation('own', '3.36.0');

    expect(invocation).toEqual({
      command: 'npx',
      prefix: ['-y', 'fallow@3.36.0'],
      suffix: [],
    });
  });

  it("runs a seeded checkout's own pinned fallow", () => {
    const invocation = fallowInvocation('elsewhere', '3.36.0');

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
    const groupings = fallowGroupings('audit', false);

    expect(groupings).toEqual(['directory']);
  });

  it('scores an audited monorepo by directory and by package', () => {
    const groupings = fallowGroupings('audit', true);

    expect(groupings).toEqual(['directory', 'package']);
  });

  it.each(['own', 'elsewhere'] as const)(
    'keeps both groupings on a %s checkout',
    (checkout) => {
      const groupings = fallowGroupings(checkout, false);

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
      const invocation = pythonToolInvocation(tool, version);

      expect(invocation).toEqual({
        command: 'uvx',
        prefix: ['--no-config', '--from', `${tool}==${version}`, tool],
      });
    },
  );
});
