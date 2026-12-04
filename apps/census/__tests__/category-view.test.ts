import { describe, expect, it } from 'vitest';

import {
  categoryOverview,
  categorySubtitle,
  categoryTitle,
  codeCoverageWords,
  coverageWords,
  drawsNothing,
  hiddenSections,
  narrowMeasurement,
  nothingMeasured,
} from '@/lib/category-view.ts';
import { CATEGORIES } from '@/lib/measurement.ts';
import { overviewOf } from '@/lib/overview.ts';
import { workspaceHref } from '@/lib/workspace-address.ts';
import { sample } from './sample';

const { measurement, history } = sample();

describe('narrowMeasurement', () => {
  it('keeps the category’s workspaces and the gaps filed against them', () => {
    // Act
    const apps = narrowMeasurement(measurement, 'apps');

    // Assert
    const names = new Set(apps.workspaces.map((ws) => ws.name));
    expect(apps.workspaces.every((ws) => ws.category === 'apps')).toBe(true);
    expect(apps.gaps).toEqual(measurement.gaps.filter((g) => names.has(g.workspace)));
    expect(apps.gaps.length).toBe(51);
  });

  it('keeps the hotspots and refactor targets under the category’s workspaces', () => {
    // Act
    const scripts = narrowMeasurement(measurement, 'scripts');

    // Assert
    const paths = [...scripts.health.hotspots, ...scripts.health.refactorTargets].map(
      ({ path }) => path,
    );
    expect(paths.length).toBe(9);
    expect(paths.every((p) => /^(scripts|\.sandcastle)\//.test(p))).toBe(true);
  });

  it('splits the repository: every workspace and every gap is in exactly one category', () => {
    // Act
    const parts = CATEGORIES.map((category) => narrowMeasurement(measurement, category));

    // Assert
    const count = (pick: (m: typeof measurement) => number) =>
      parts.reduce((sum, part) => sum + pick(part), 0);
    expect(count((m) => m.workspaces.length)).toBe(measurement.workspaces.length);
    expect(count((m) => m.gaps.length)).toBe(measurement.gaps.length);
  });

  it('leaves each page where the whole measurement addresses it', () => {
    // Arrange: two workspaces share a leaf across categories, so each takes its whole path.
    const [ui, ...rest] = measurement.workspaces;
    const twin = {
      ...ui!,
      name: '@gate/ui-app',
      path: 'apps/ui',
      category: 'apps',
    } as const;
    const whole = { ...measurement, gaps: [], workspaces: [ui!, twin, ...rest] };

    // Act
    const packages = narrowMeasurement(whole, 'packages');

    // Assert
    expect(workspaceHref(packages, ui!)).toBe('/packages-ui');
    expect(workspaceHref(packages, ui!)).toBe(workspaceHref(whole, ui!));
  });
});

describe('categoryOverview', () => {
  it('recomputes Code and Acceptance over the category, and draws no other coverage row', () => {
    // Act
    const { coverage } = categoryOverview(measurement, 'apps');

    // Assert
    expect(coverage).toEqual([
      {
        dimension: 'code',
        name: 'Code',
        detail: 'lines covered · 92.7% of files reached by a test',
        value: 95.2,
      },
      {
        dimension: 'acceptance',
        name: 'Acceptance',
        detail: '2 of 4 apps a scenario visits',
        value: 50,
      },
    ]);
  });

  it('draws no Acceptance row outside the apps, which no scenario visits', () => {
    // Act
    const { coverage } = categoryOverview(measurement, 'packages');

    // Assert
    expect(coverage.map((row) => row.dimension)).toEqual(['code']);
  });

  it('keeps the metrics that are sums over workspaces, as of now', () => {
    // Act
    const { metrics } = categoryOverview(measurement, 'apps');

    // Assert
    expect(metrics.map((m) => [m.key, m.value])).toEqual([
      ['code', '95.2'],
      ['visual', '22 / 34'],
      ['acceptance', '2 / 4'],
      ['health', '5 / 5'],
      ['unstoried', '20 / 34'],
      ['loading', '13 / 17'],
    ]);
    expect(new Set(metrics.map((m) => `${m.change} ${m.period}`))).toEqual(
      new Set(['— now']),
    );
  });

  it('drops a metric that counts nothing in the category, and fallow’s score', () => {
    // Act
    const { metrics } = categoryOverview(measurement, 'scripts');

    // Assert
    expect(metrics.map((m) => [m.key, m.value])).toEqual([['health', '1 / 2']]);
  });

  it('leaves out what the measurement holds for the repository alone', () => {
    // Act
    const overview = categoryOverview(measurement, 'apps');

    // Assert
    expect(overview).toMatchObject({
      pyramid: null,
      testPyramid: null,
      trend: [],
      health: null,
      dead: null,
      styling: null,
    });
    expect(overview.summary.highlights.map((h) => h.tone)).not.toContain('health');
  });

  it('roots the code-coverage and complexity figures at the category', () => {
    // Act
    const { codeCoverage, hotspots } = categoryOverview(measurement, 'packages');

    // Assert
    expect(hotspots.complexity.label).toBe('packages');
    expect(codeCoverage.label).toBe('packages');
    expect(codeCoverage.children?.map((child) => child.label)).toEqual([
      '@gate/ui',
      '@gate/links',
      '@gate/logger',
      '@gate/visual-diff',
    ]);
  });

  it('names the category in the checklist Copy Markdown hands out', () => {
    // Act
    const { markdown } = categoryOverview(measurement, 'scripts').exports;

    // Assert
    expect(markdown.split('\n')[0]).toBe(
      '# Census · climaa/acceptance-gate · 0514dc9 · 20 Nov 2026 · scripts',
    );
    expect(markdown).toContain('## Code (2)');
    expect(markdown).not.toContain('## Visual');
  });
});

describe('hiddenSections', () => {
  it('hides nothing on the repository’s own pages', () => {
    expect(hiddenSections(overviewOf(measurement, history), null).size).toBe(0);
  });

  it('hides each card the category has nothing for', () => {
    // Act
    const hidden = hiddenSections(categoryOverview(measurement, 'scripts'), 'scripts');

    // Assert
    expect([...hidden]).toEqual(['coverage', 'stories', 'states', 'trend']);
  });
});

describe('drawsNothing', () => {
  const hidden = new Set(['coverage', 'metrics'] as const);

  it('is true when every card the page would draw is hidden and it has no gap', () => {
    expect(drawsNothing(hidden, ['coverage', 'metrics'], 0)).toBe(true);
  });

  it.each([
    ['a gap is left', ['coverage', 'metrics'], 1],
    ['a card is left', ['coverage', 'stories'], 0],
    ['a card of the dimension’s own is left', ['coverage', 'metrics', 'health'], 0],
  ])('is false when %s', (_, sections, gaps) => {
    expect(drawsNothing(hidden, sections, gaps)).toBe(false);
  });
});

describe('a category page’s words', () => {
  it('titles the page with the category, after its dimension on a dimension’s page', () => {
    expect(categoryTitle('apps')).toBe('apps');
    expect(categoryTitle('apps', 'code')).toBe('Code · apps');
  });

  it('says under the title what the page is kept to', () => {
    expect(categorySubtitle('scripts')).toBe(
      "What this repository's scripts have covered, and every gap left to file in them.",
    );
    expect(categorySubtitle('scripts', 'health')).toBe(
      "Health in this repository's scripts, and every Health gap left to file in them.",
    );
  });

  it('names the category in the coverage card, and the repository on its own pages', () => {
    expect(coverageWords(null).title).toBe('Repository coverage');
    expect(coverageWords('apps')).toEqual({
      title: 'Coverage of apps',
      description:
        "How much of this repository's apps each dimension covers. Gaps are what is left.",
    });
  });

  it('drops the repository level from the code-coverage line on a category’s page', () => {
    expect(codeCoverageWords(null)).toMatch(/^Repository, category, workspace: /);
    expect(codeCoverageWords('scripts')).toMatch(/^Category, workspace: /);
  });

  it('says in one line that a page has nothing to draw', () => {
    expect(nothingMeasured('packages')).toBe(
      "Nothing is measured in this repository's packages.",
    );
    expect(nothingMeasured('packages', 'acceptance')).toBe(
      "Acceptance measures nothing in this repository's packages.",
    );
  });
});
