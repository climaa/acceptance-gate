import { describe, expect, it } from 'vitest';

import { FEATURE_MAP } from '@/lib/features.ts';
import { loadingPrompt } from '@/lib/gap-prompt.ts';
import type { History, Measurement, Workspace } from '@/lib/measurement.ts';
import {
  complexityTree,
  heat,
  kilo,
  overviewOf,
  signed,
  statesOf,
} from '@/lib/overview.ts';
import { sample } from './sample';

const { measurement, history } = sample();
const view = overviewOf(measurement, history);
const states = statesOf(measurement, FEATURE_MAP);

describe('overviewOf the sample: the figures at the top', () => {
  it('rows each dimension at its latest history value, with its 30-day delta', () => {
    // Act & Assert
    expect(view.coverage.map((r) => [r.name, r.value, r.delta, r.detail])).toEqual([
      ['Code', 31, 7, 'lines covered · 93.7% of files reached by a test'],
      ['Visual', 76, 7, '52 of 64 with story · tile · baseline'],
      ['Acceptance', 50, 25, '2 of 4 apps a scenario visits'],
      ['Health', 90.9, 9.1, '10 of 11 scopes under the complexity ceiling'],
    ]);
  });

  it('counts the screenshots far from their tile beside the stories that have one', () => {
    // Arrange
    const far = (key: string): Measurement['gaps'][number] => ({
      id: `tile-mismatch:apps/visual-diff-ui:${key}`,
      workspace: '@gate/visual-diff-ui',
      dimension: 'visual',
      kind: 'tile-mismatch',
      subject: key,
      title: `${key}: 77.2 % from its tile on 05-screens-visual-diff-ui-1`,
    });
    const gaps = [...measurement.gaps, far('a--one'), far('a--two')];

    // Act
    const { coverage } = overviewOf({ ...measurement, gaps }, history);

    // Assert
    expect(coverage.find((r) => r.name === 'Visual')?.detail).toBe(
      '52 of 64 with story · tile · baseline · 2 far from their tile',
    );
  });

  it('tables the same figures, with the counts measured now', () => {
    // Act & Assert
    expect(
      view.metrics.map((r) => [
        r.dimension,
        r.metric,
        r.value,
        r.unit,
        r.change,
        r.period,
      ]),
    ).toEqual([
      ['Code', 'lines covered', '31', '%', '+7 pts', '30 d'],
      ['Visual', 'story · tile · baseline', '52 / 64', 'components', '+7 pts', '30 d'],
      ['Acceptance', 'apps visited', '2 / 4', 'apps', '+25 pts', '30 d'],
      ['Health', 'scopes under the ceiling', '10 / 11', 'scopes', '+9.1 pts', '30 d'],
      ['Health', 'fallow score', '84.7', 'of 100', '+2.1', '30 d'],
      ['Visual', 'components without a story', '21 / 65', 'components', '—', 'now'],
      ['Visual', 'routes without loading', '13 / 17', 'routes', '—', 'now'],
      ['Code', 'gaps left to file', '9', 'gaps', '—', 'now'],
      ['Visual', 'gaps left to file', '46', 'gaps', '—', 'now'],
      ['Acceptance', 'gaps left to file', '2', 'gaps', '—', 'now'],
      ['Health', 'gaps left to file', '0', 'gaps', '—', 'now'],
    ]);
  });

  it('counts the same gaps in the metrics as in the gap pills, dimension by dimension', () => {
    // Act
    const rows = view.metrics.filter((r) => r.key.startsWith('gaps-'));

    // Assert
    expect(rows.map((r) => [r.of, Number(r.value)])).toEqual(
      view.gapPills.gaps.map((g) => [g.dimension, g.count]),
    );
  });

  it('draws no pyramid of dimensions: its bands would count three units', () => {
    // Act & Assert
    expect(view).not.toHaveProperty('pyramid');
  });

  it('draws the tests by kind for the Code page: unit, integration, end to end', () => {
    // Act & Assert
    expect(view.testPyramid).toEqual({
      bands: [
        { dimension: 'code', label: 'Unit · vitest cases', count: 2060 },
        { dimension: 'visual', label: 'Integration · vitest cases', count: 1490 },
        { dimension: 'acceptance', label: 'End to end · scenarios', count: 88 },
      ],
      caption: 'Log scale · 58% of the 3.6k vitest cases are unit tests',
    });
  });

  it('counts gaps per dimension, Health included at zero', () => {
    // Act & Assert
    expect(view.gapPills.gaps.map((g) => [g.label, g.count])).toEqual([
      ['code', 9],
      ['visual', 46],
      ['accept.', 2],
      ['health', 0],
    ]);
    expect(view.gapPills.caption).toBe('57 gaps, each one an issue to file.');
  });
});

describe('overviewOf the sample: stories and screen states', () => {
  it('lists each workspace missing stories, named from its gaps', () => {
    // Act & Assert
    expect(view.stories.unstoried).toBe(21);
    expect(view.stories.total).toBe(65);
    expect(
      view.stories.workspaces.map((w) => [w.name, w.total, w.missing.length]),
    ).toEqual([
      ['@gate/ui', 31, 1],
      ['@gate/visual-diff-ui', 19, 14],
      ['@gate/blog', 11, 5],
      ['@gate/manual', 4, 1],
    ]);
  });

  it("links each workspace to its page, and its missing count to that page's gaps", () => {
    // Arrange
    const blog = view.stories.workspaces.find((w) => w.name === '@gate/blog')!;

    // Assert
    expect([blog.href, blog.missingHref]).toEqual(['/blog', '/blog#census-gaps-title']);
  });

  it('sums the three route states and names the routes without loading', () => {
    // Act & Assert
    expect(states.caption).toBe(
      "Next.js route files across 17 routes in console, blog and manual. error and not-found are inherited from each app's root.",
    );
    expect(states.pies[0]).toEqual({
      name: 'loading',
      own: 3,
      inherited: 1,
      none: 13,
    });
    expect(states.heading).toBe('13 routes without loading');
    expect(states.withoutLoading.find((w) => w.app === 'console')).toMatchObject({
      app: 'console',
      path: 'apps/visual-diff-ui',
      routes: [
        '/',
        '/report/[id]',
        '/report/[id]/compare/[key]',
        '/set/[label]',
        '/set/[label]/shot/[key]',
      ],
    });
  });

  it("gives each app's row a /sc:implement prompt for that app's routes alone", () => {
    // Act
    const console_ = states.withoutLoading.find((w) => w.app === 'console')!;

    // Assert
    expect(console_.prompt).toBe(loadingPrompt('apps/visual-diff-ui', console_.routes));
    expect(console_.prompt).toMatch(
      /^\/sc:implement add an own loading\.tsx to apps\/visual-diff-ui for \/, /,
    );
    expect(console_.prompt).toContain('/set/[label] and /set/[label]/shot/[key]:');
  });
});

describe('statesOf with routes exempt from loading', () => {
  it('lists no exempt route and keeps the pies as measured', () => {
    // Arrange
    const { measurement, map } = sample();
    const blog = statesOf(measurement, map).withoutLoading.find((w) => w.app === 'blog')!;
    const [exempt, ...rest] = blog.routes;
    const exempting = { ...map, noLoading: { 'apps/blog': [exempt!] } };

    // Act
    const states = statesOf(measurement, exempting);

    // Assert
    const row = states.withoutLoading.find((w) => w.app === 'blog')!;
    expect(row.routes).toEqual(rest);
    expect(row.prompt).toBe(loadingPrompt('apps/blog', rest));
    expect(states.pies).toEqual(statesOf(measurement, map).pies);
  });

  it('drops the row of an app whose every route without loading is exempt', () => {
    // Arrange
    const { measurement, map } = sample();
    const blog = statesOf(measurement, map).withoutLoading.find((w) => w.app === 'blog')!;
    const exempting = { ...map, noLoading: { 'apps/blog': [...blog.routes] } };

    // Act
    const states = statesOf(measurement, exempting);

    // Assert
    expect(states.withoutLoading.map((w) => w.app)).not.toContain('blog');
  });
});

/**
 * A Python-only repository: the Python tools' Health block, which has no score,
 * duplication, profiles, CRAP or fallow-only dead counts, and history points that
 * recorded only the functions over the ceiling and the dead files.
 */
function pythonOnly(): { measurement: Measurement; history: History } {
  const { measurement, history } = sample();
  return {
    measurement: {
      ...measurement,
      tools: { radon: '6.0.1', complexipy: '9.0.0', vulture: '2.16', node: '22.20.0' },
      health: {
        penalties: [],
        dead: { files: 2, exports: 7, totalFiles: 5, totalExports: 9 },
        hotspots: [],
        refactorTargets: [],
      },
    },
    history: {
      schema: 1,
      points: history.points.map((p) => ({
        ...p,
        dimensions: { ...p.dimensions, health: null },
        fallow: { overCeiling: p.fallow.overCeiling, deadFiles: 2 },
      })),
    },
  };
}

describe('overviewOf a Python-only repository: health', () => {
  const python = pythonOnly();
  const view = overviewOf(python.measurement, python.history);

  it('heads the card with the functions over the ceiling, from complexipy, with no score, grade or profile', () => {
    // Act & Assert
    expect(view.health).toMatchObject({
      overCeiling: 3,
      source: 'cognitive, over 20 · complexipy 9.0.0',
    });
    expect(view.health).not.toHaveProperty('score');
    expect(view.health).not.toHaveProperty('grade');
    expect(view.health).not.toHaveProperty('unitSize');
    expect(view.health).not.toHaveProperty('interfacing');
  });

  it('leaves out the CRAP and duplication sparks rather than drawing them at zero', () => {
    // Act & Assert
    expect(view.health!.sparks.map((s) => s.label)).toEqual([
      'Over ceiling',
      'Dead files',
    ]);
  });

  it('rows the dead files and exports alone, each a share of what was read', () => {
    // Act & Assert
    expect(view.dead!.rows.map((r) => [r.name, r.value])).toEqual([
      ['Unused files', '40%'],
      ['Unused exports', '77.8%'],
    ]);
  });

  it('links no row without paths, and has no prompt for the boundaries only fallow checks', () => {
    // Act & Assert
    expect(view.dead!.rows.map((r) => r.href)).toEqual([undefined, undefined]);
    expect(view.dead).not.toHaveProperty('href');
    expect(view.dead).not.toHaveProperty('boundariesPrompt');
  });

  it('dashes the fallow score in the metrics table', () => {
    // Act & Assert
    expect(view.metrics.find((r) => r.key === 'score')?.value).toBe('—');
  });
});

describe('overviewOf the sample: health', () => {
  it('scores the repository with its source and its 30-day delta', () => {
    // Act & Assert
    expect(view.health).toMatchObject({
      score: 84.7,
      grade: 'B',
      delta: 2.1,
      source: 'of 100 · fallow 3.36.0',
    });
  });

  it("draws the tile's four panels, in its order", () => {
    // Act & Assert
    expect(
      view.health!.sparks.map((s) => [
        s.label,
        s.value,
        s.delta,
        s.better,
        s.series.length,
      ]),
    ).toEqual([
      ['CRAP ≥ 30', '7', -3, 'down', 11],
      ['Over ceiling', '3', -1, 'down', 11],
      ['Duplication', '1.6%', -0.4, 'down', 11],
      ['Dead files', '49', undefined, 'down', 0],
    ]);
  });

  it('reads the semantic duplication beside the mild figure, and nowhere else', () => {
    // Act & Assert
    expect(view.health!.sparks.map((s) => s.aside)).toEqual([
      undefined,
      undefined,
      '6.9% semantic',
      undefined,
    ]);
  });

  it('draws dead files over time from the points that recorded them', () => {
    // Arrange
    const { measurement, history } = sample();
    const counts = new Map([
      [8, 53],
      [9, 51],
      [10, 49],
    ]);
    const recorded: History = {
      ...history,
      points: history.points.map((p, i) => ({
        ...p,
        fallow: { ...p.fallow, deadFiles: counts.get(i) },
      })),
    };

    // Act
    const dead = overviewOf(measurement, recorded).health!.sparks.at(-1);

    // Assert
    expect(dead).toMatchObject({ value: '49', series: [53, 51, 49] });
    expect(dead?.delta).toBeUndefined();
  });

  it("draws a day measured twice once in each sparkline, at the day's last value", () => {
    // Arrange
    const { measurement, history } = sample();
    const last = history.points.at(-1)!;
    const earlier = {
      ...last,
      measuredAt: last.measuredAt.slice(0, 10) + 'T06:31:00.000Z',
      fallow: { ...last.fallow, crapOver: 99 },
    };
    const twice: History = {
      ...history,
      points: [...history.points.slice(0, -1), earlier, last],
    };

    // Act
    const crap = overviewOf(measurement, twice).health!.sparks[0];

    // Assert
    expect(crap?.series).toHaveLength(11);
    expect(crap?.series.at(-1)).toBe(last.fallow.crapOver);
    expect(crap?.series).not.toContain(99);
  });

  it('compares dead files with the point 30 days back when it recorded them', () => {
    // Arrange
    const { measurement, history } = sample();
    const recorded: History = {
      ...history,
      points: history.points.map((p, i, all) => ({
        ...p,
        fallow: { ...p.fallow, deadFiles: i === all.length - 1 ? 49 : 53 },
      })),
    };

    // Act
    const dead = overviewOf(measurement, recorded).health!.sparks.at(-1);

    // Assert
    expect(dead?.delta).toBe(-4);
  });

  it('lists dead code and the styling findings', () => {
    // Act & Assert
    expect(view.dead!.rows.map((d) => d.value)).toEqual(['49', '76', '2', '2', '0']);
    expect(view.dead!.rows.map((d) => [d.detail, d.href])).toEqual([
      ['49 to verify', '/dimension/health/dead-code/files'],
      ['3 medium · 73 low', '/dimension/health/dead-code/exports'],
      ['2 low', '/dimension/health/dead-code/types'],
      ['2 high', '/dimension/health/dead-code/unlisted-dependencies'],
      ['import cycles between modules', undefined],
    ]);
    expect(view.styling?.findings.map((f) => f.value)).toEqual([
      '1',
      '4',
      '71',
      '1',
      '12',
    ]);
    expect(view.styling!.findings.map((f) => [f.detail, f.href])).toEqual([
      ['1 to verify', '/dimension/health/styling/token-drift'],
      ['3 medium · 1 low', '/dimension/health/styling/duplicate-blocks'],
      ['19 medium · 52 low', '/dimension/health/styling/complex-selectors'],
      ['1 to verify', '/dimension/health/styling/important'],
      ['12 to verify', '/dimension/health/styling/unused-classes'],
    ]);
    expect(view.styling?.source).toBe('of 100 · fallow 3.36.0');
  });

  it('labels what costs styling points, the free ones kept for the note', () => {
    // Arrange
    const { measurement, history } = sample();
    Object.assign(measurement.health.styling!, {
      penalties: [
        { name: 'duplication', points: 1 },
        { name: 'dead surface', points: 0.3 },
        { name: 'broken references', points: 0 },
        { name: 'token erosion', points: 0 },
        { name: 'structural', points: 0 },
      ],
    });

    // Act
    const styling = overviewOf(measurement, history).styling;

    // Assert
    expect(styling?.penalties).toEqual([
      { name: 'Duplication', points: 1 },
      { name: 'Dead surface', points: 0.3 },
      { name: 'Broken references', points: 0 },
      { name: 'Token erosion', points: 0 },
      { name: 'Structure', points: 0 },
    ]);
  });

  it('has no styling penalties when the measurement recorded none', () => {
    // Arrange
    const { measurement, history } = sample();
    delete measurement.health.styling!.penalties;

    // Act
    const styling = overviewOf(measurement, history).styling;

    // Assert
    expect(styling?.penalties).toEqual([]);
  });

  it('gives unused files and exports their share of what was measured', () => {
    // Arrange
    const { measurement, history } = sample();
    Object.assign(measurement.health.dead, { totalFiles: 822, totalExports: 1752 });

    // Act
    const rows = overviewOf(measurement, history).dead!.rows;

    // Assert
    expect(rows.slice(0, 2)).toMatchObject([
      { name: 'Unused files', value: '6%', share: 6 },
      { name: 'Unused exports', value: '4.3%', share: 4.3 },
    ]);
    expect(rows.slice(2).map((r) => r.share)).toEqual([undefined, undefined, undefined]);
  });

  it('says what each share is of where the measurement kept no paths to split', () => {
    // Arrange
    const { measurement, history } = sample();
    Object.assign(measurement.health.dead, { totalFiles: 822 });
    delete measurement.health.deadCode;

    // Act
    const row = overviewOf(measurement, history).dead!.rows[0];

    // Assert
    expect(row).toMatchObject({ detail: '49 of 822', value: '6%' });
    expect(row).not.toHaveProperty('href');
  });

  it('keeps the plain count when the measurement recorded no total', () => {
    // Arrange
    const { measurement, history } = sample();
    delete measurement.health.deadCode;

    // Act
    const rows = overviewOf(measurement, history).dead!.rows;

    // Assert
    expect(rows[0]).toMatchObject({
      name: 'Unused files',
      detail: 'files nothing imports',
      value: '49',
    });
    expect(rows[0]).not.toHaveProperty('share');
    expect(rows[1]).toMatchObject({
      name: 'Unused exports',
      detail: 'exports nothing imports',
      value: '76',
    });
    expect(rows[1]).not.toHaveProperty('share');
  });

  it('keeps the plain count when there was nothing to take a share of', () => {
    // Arrange
    const { measurement, history } = sample();
    Object.assign(measurement.health.dead, { files: 0, totalFiles: 0 });

    // Act
    const row = overviewOf(measurement, history).dead!.rows[0];

    // Assert
    expect(row).toEqual({
      name: 'Unused files',
      detail: 'files nothing imports',
      value: '0',
    });
  });

  it.each([
    [undefined, false],
    [false, false],
    [true, true],
  ])('reads boundaries recorded as %s as configured: %s', (recorded, configured) => {
    // Arrange
    const { measurement, history } = sample();
    Object.assign(measurement.health.dead, { boundaries: recorded });

    // Act
    const { dead } = overviewOf(measurement, history);

    // Assert
    expect(dead?.boundariesConfigured).toBe(configured);
  });

  it('marks the hotspots that are refactor targets, and shows the top five targets', () => {
    // Act & Assert
    expect(view.hotspots.dots.filter((d) => d.hot).map((d) => d.path)).toEqual([
      'board-scale-integrity.mjs',
      'policy.test.mjs',
      'comparison.ts',
    ]);
    expect(view.hotspots.targets.map((t) => t.priority)).toEqual([
      35, 32.5, 32.4, 29.4, 27.5,
    ]);
    expect(view.hotspots.targetCount).toBe(9);
    expect(view.hotspots.targets[0]?.href).toMatch(
      /\/blob\/0514dc9a[0-9a-f]+\/scripts\/pen\/place-tiles\.js$/,
    );
  });

  it('leaves the action empty when the measurement recorded no recommendation', () => {
    // Act & Assert
    expect(view.hotspots.targets.map((t) => t.action)).toEqual(['', '', '', '', '']);
  });

  it('carries the action of a target whose recommendation was recorded', () => {
    // Arrange
    const { measurement, history } = sample();
    Object.assign(measurement.health.refactorTargets[1]!, {
      recommendation: 'Remove 5 unused exports to reduce surface area (100% dead)',
    });

    // Act
    const { targets } = overviewOf(measurement, history).hotspots;

    // Assert
    expect(targets.map((t) => t.action)).toEqual([
      '',
      'remove 5 unused exports',
      '',
      '',
      '',
    ]);
  });

  it('labels a crowded dot on its left', () => {
    // Act & Assert
    expect(view.hotspots.dots.filter((d) => d.hot).map((d) => [d.path, d.label])).toEqual(
      [
        ['board-scale-integrity.mjs', 'end'],
        ['policy.test.mjs', 'start'],
        ['comparison.ts', 'end'],
      ],
    );
  });

  it('folds the hotspots into workspace and folder, top-level files under (root)', () => {
    // Arrange
    const tree = view.hotspots.complexity;

    // Assert
    expect(tree.children?.map((c) => [c.label, c.children?.map((f) => f.label)])).toEqual(
      [
        ['scripts/', ['pen', '(root)']],
        ['@gate/visual-diff-ui', ['lib', 'components', '__tests__']],
        ['.sandcastle/', ['(root)']],
        ['@gate/e2e', ['(root)']],
      ],
    );
    expect(tree.children?.[0]?.children?.[1]).toEqual({
      label: '(root)',
      detail: '2 files',
      weight: 0.31,
      tone: 'heat-4',
    });
  });

  it('keeps a hotspot outside every workspace under the repository root', () => {
    // Arrange
    const stray: Measurement = {
      ...measurement,
      health: {
        ...measurement.health,
        hotspots: [{ path: 'turbo.json', churn: 3, complexity: 0.01 }],
      },
    };

    // Act & Assert
    expect(complexityTree(stray).children).toEqual([
      {
        label: '(root)',
        children: [{ label: '(root)', detail: '1 file', weight: 0.01, tone: 'heat-1' }],
      },
    ]);
  });
});

describe('overviewOf the sample: coverage by workspace and the rest', () => {
  it('sizes measured workspaces by lines and toned by their floor', () => {
    // Act
    const root = view.codeCoverage;

    // Assert
    expect(root.detail).toBe('15.3k lines · 2 of 11 workspaces measure');
    expect(root.children?.map((c) => [c.label, c.detail])).toEqual([
      ['apps', '12k lines'],
      ['scripts', 'unmeasured'],
      ['packages', '3.3k lines'],
    ]);
    expect(root.children?.[0]?.children?.[0]).toMatchObject({
      label: '@gate/visual-diff-ui',
      detail: '95.2% · floor 94',
      tone: 'success',
    });
    expect(root.children?.[0]?.children?.[1]).toMatchObject({
      detail: 'unmeasured',
      tone: 'danger',
    });
  });

  it('carries every gap', () => {
    // Act & Assert
    expect(view.gaps).toHaveLength(57);
  });
});

describe('overviewOf a thin measurement', () => {
  const ui = measurement.workspaces.find((ws) => ws.name === '@gate/ui')!;
  const underFloor: Workspace = {
    ...ui,
    dimensions: {
      ...ui.dimensions,
      code: {
        ...(ui.dimensions.code as Extract<
          Workspace['dimensions']['code'],
          { state: 'measured' }
        >),
        floor: 99.5,
      },
      visual: {
        dimension: 'visual',
        state: 'measured',
        components: { total: 0, storied: 0, tiled: 0, baselined: 0 },
      },
    },
  };
  const noFloor: Workspace = {
    ...ui,
    name: '@gate/nofloor',
    path: 'packages/nofloor',
    dimensions: {
      ...ui.dimensions,
      code: {
        dimension: 'code',
        state: 'measured',
        lines: { covered: 1, total: 2, pct: 50 },
        staticReachPct: 50,
        files: [],
      },
      visual: { dimension: 'visual', state: 'not-applicable', reason: 'No components' },
    },
  };
  const thin: Measurement = {
    ...measurement,
    tools: {},
    pyramid: { unit: 10, visual: 0, acceptance: 0 },
    health: { ...measurement.health, styling: undefined, crapSource: 'measured' },
    workspaces: [underFloor, noFloor],
    gaps: [],
  };
  const oneDay: History = {
    schema: 1,
    points: [
      {
        ...history.points.at(-1)!,
        dimensions: { code: null, visual: null, acceptance: null, health: null },
      },
    ],
  };
  const thinView = overviewOf(thin, oneDay);

  it('has no deltas, and a dash for a code value the history lacks', () => {
    // Act & Assert
    expect(thinView.coverage.every((r) => r.delta === undefined && r.value === 0)).toBe(
      true,
    );
    expect(thinView.metrics[0]?.value).toBe('—');
    expect(thinView.metrics[0]?.change).toBe('—');
    expect(thinView.health!.delta).toBeUndefined();
  });

  it('leaves out what was not measured', () => {
    // Act & Assert
    expect(thinView.styling).toBeNull();
    expect(thinView.health!.source).toBe('of 100');
    expect(thinView.stories.workspaces).toEqual([]);
    expect(statesOf(thin, FEATURE_MAP).caption).toBe('No Next.js route is measured.');
    expect(statesOf(thin, FEATURE_MAP).withoutLoading).toEqual([]);
  });

  it('tones a workspace under its floor, and prints one without a floor bare', () => {
    // Act
    const leaves = thinView.codeCoverage.children?.[0]?.children;

    // Assert
    expect(leaves?.map((l) => [l.detail, l.tone])).toEqual([
      ['98.9% · floor 99.5', 'warning'],
      ['50%', 'success'],
    ]);
  });

  it('gives a panel no delta when the history is shorter than the window', () => {
    // Act & Assert
    expect(thinView.health!.sparks.map((s) => s.delta)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('draws no sparklines with no history', () => {
    // Act & Assert
    expect(overviewOf(thin, { schema: 1, points: [] }).health!.sparks).toEqual([]);
  });

  it('says the routes are not all inherited when one app has its own', () => {
    // Arrange
    const blog = measurement.workspaces.find((ws) => ws.name === '@gate/blog')!;
    const visual = blog.dimensions.visual as Extract<
      Workspace['dimensions']['visual'],
      { state: 'measured' }
    >;
    const own: Measurement = {
      ...measurement,
      workspaces: [
        {
          ...blog,
          dimensions: {
            ...blog.dimensions,
            visual: {
              ...visual,
              routes: { ...visual.routes!, error: { own: 1, inherited: 6, none: 0 } },
            },
          },
        },
      ],
      gaps: [],
    };

    // Act
    const caption = statesOf(own, FEATURE_MAP).caption;

    // Assert
    expect(caption).toBe('Next.js route files across 7 routes in blog.');
  });
});

describe('the small formatters', () => {
  it('signs a number with a true minus', () => {
    // Act & Assert
    expect([signed(7), signed(-3), signed(0)]).toEqual(['+7', '−3', '0']);
  });

  it('prints thousands as k', () => {
    // Act & Assert
    expect([kilo(999), kilo(15290), kilo(12000)]).toEqual(['999', '15.3k', '12k']);
  });

  it('steps complexity density into four heats', () => {
    // Act & Assert
    expect([heat(0.01), heat(0.05), heat(0.1), heat(0.2)]).toEqual([
      'heat-1',
      'heat-2',
      'heat-3',
      'heat-4',
    ]);
  });
});

describe("overviewOf with another repository's feature map", () => {
  it('counts only the apps that map deploys', () => {
    // Arrange
    const map = { apps: { web: 'apps/blog' }, features: {}, localFeatures: [] };

    // Act
    const row = overviewOf(measurement, history, { map }).metrics.find(
      (r) => r.metric === 'apps visited',
    );

    // Assert
    expect(row?.value).toBe('1 / 1');
  });
});
