import { describe, expect, it } from 'vitest';

import { gapRows } from '@/lib/filter.ts';
import { gapPrompt } from '@/lib/gap-prompt.ts';
import { deriveGaps, notRunScenarios } from '@/lib/gaps.ts';
import type { Measurement } from '@/lib/measurement.ts';
import { validateMeasurement } from '@/lib/validate.ts';
import { workspaceView } from '@/lib/workspace.ts';
import { sample } from './sample';

const FILE = 'apps/e2e/features/acceptance/blog.feature';
const OTHER = 'apps/e2e/features/acceptance/about.feature';

/** The sample with scenarios of the blog's features that no lane runs, and the gaps they open. */
function withNotRun(scenarios = 2): Measurement {
  const { measurement, map } = structuredClone(sample());
  const blog = measurement.workspaces.find((ws) => ws.path === 'apps/blog')!;
  Object.assign(blog.dimensions.acceptance, {
    scenarios,
    notRun: [
      { file: OTHER, scenarios: ['The page states who writes'] },
      { file: FILE, scenarios: ['A draft is not listed', 'A tag lists its posts'] },
    ],
  });
  const kept = measurement.gaps.filter(({ workspace }) => workspace !== blog.name);
  const derived = deriveGaps(measurement.workspaces, {}, map).filter(
    ({ workspace, dimension }) => workspace === blog.name && dimension === 'acceptance',
  );
  const others = measurement.gaps.filter(
    ({ workspace, dimension }) => workspace === blog.name && dimension !== 'acceptance',
  );
  return { ...measurement, gaps: [...kept, ...others, ...derived] };
}
const notRunGaps = (m: Measurement) =>
  m.gaps.filter((g) => g.kind === 'scenario-not-run');

describe('the scenario-not-run gap', () => {
  it('is one per feature file, counting its scenarios, in the app the feature visits', () => {
    // Act
    const gaps = notRunGaps(withNotRun());

    // Assert
    expect(gaps).toEqual([
      {
        id: `scenario-not-run:apps/blog:${OTHER}`,
        dimension: 'acceptance',
        workspace: '@gate/blog',
        kind: 'scenario-not-run',
        subject: OTHER,
        title: `@gate/blog: 1 scenario of ${OTHER} is run by no lane`,
      },
      {
        id: `scenario-not-run:apps/blog:${FILE}`,
        dimension: 'acceptance',
        workspace: '@gate/blog',
        kind: 'scenario-not-run',
        subject: FILE,
        title: `@gate/blog: 2 scenarios of ${FILE} are run by no lane`,
      },
    ]);
  });

  it('stands beside the gap of an app no scenario visits', () => {
    // Act
    const kinds = withNotRun(0)
      .gaps.filter(
        ({ workspace, dimension }) =>
          workspace === '@gate/blog' && dimension === 'acceptance',
      )
      .map(({ kind }) => kind);

    // Assert
    expect(kinds).toEqual(['app-unvisited', 'scenario-not-run', 'scenario-not-run']);
  });

  it('is a measurement the validators take', () => {
    // Arrange
    const { map } = sample();

    // Act
    const problems = validateMeasurement(withNotRun(), map);

    // Assert
    expect(problems).toEqual([]);
  });

  it('hands its scenarios’ names to the command its row copies', () => {
    // Arrange
    const measurement = withNotRun();
    const blog = measurement.workspaces.find((ws) => ws.path === 'apps/blog')!;
    const [, gap] = notRunGaps(measurement);

    // Act
    const names = notRunScenarios(blog, gap!);
    const row = workspaceView(measurement, 'blog')!
      .gaps.groups.flatMap((group) => group.rows)
      .find(({ id }) => id === gap!.id)!;

    // Assert
    expect(names).toEqual(['A draft is not listed', 'A tag lists its posts']);
    expect(row.prompt).toContain(
      `run "A draft is not listed" and "A tag lists its posts" of ${FILE} in a lane`,
    );
    expect(gapRows(measurement).find(({ id }) => id === gap!.id)?.prompt).toBe(
      row.prompt,
    );
    expect(notRunScenarios(blog, { kind: 'app-unvisited', subject: FILE })).toEqual([]);
    expect(
      notRunScenarios(blog, { kind: 'scenario-not-run', subject: 'gone.feature' }),
    ).toEqual([]);
  });
});

describe('the command a scenario-not-run gap copies', () => {
  it('asks for the steps and the lane, and never for a change to the feature', () => {
    // Act
    const prompt = gapPrompt(
      {
        kind: 'scenario-not-run',
        subject: FILE,
        title: 'x',
        scenarios: ['A draft is not listed'],
      },
      'apps/blog',
    );

    // Assert
    expect(prompt).toBe(
      `/sc:implement run "A draft is not listed" of ${FILE} in a lane: write the steps it still lacks, then select it into the Playwright config it belongs to, by that config's tags or its list of features, and raise that lane's expected scenario count in the same PR. The .feature is a product requirement: leave its text and its tags as they are, and if it cannot run yet, say why and stop for owner review`,
    );
  });

  it('speaks of every scenario when it is given no name', () => {
    // Act
    const prompt = gapPrompt(
      { kind: 'scenario-not-run', subject: FILE, title: 'x' },
      'apps/blog',
    );

    // Assert
    expect(prompt).toContain(`run every scenario of ${FILE} in a lane`);
  });
});
