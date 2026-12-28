import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  PSEUDO_WORKSPACES,
  categoryOf,
  gapCounts,
  gapDiff,
  historyPoint,
  visualHeadline,
  withPoint,
} from '@/lib/assemble.ts';
import { visualShare } from '@/lib/figures.ts';
import type { Gap, GapKind, History, Measurement } from '@/lib/measurement.ts';

const FIXTURES = path.resolve(import.meta.dirname, '..', 'fixtures');
const measurement: Measurement = JSON.parse(
  readFileSync(path.join(FIXTURES, 'measurement.json'), 'utf8'),
);
const history: History = JSON.parse(
  readFileSync(path.join(FIXTURES, 'history.json'), 'utf8'),
);

describe('categoryOf', () => {
  it('puts each workspace in its category', () => {
    // Act & Assert
    expect(categoryOf('packages/ui')).toBe('packages');
    expect(categoryOf('apps/blog')).toBe('apps');
    expect(categoryOf('.sandcastle')).toBe('scripts');
  });

  it('puts every pseudo-workspace under scripts', () => {
    // Act & Assert
    expect(PSEUDO_WORKSPACES.map((ws) => categoryOf(ws.path))).toEqual([
      'scripts',
      'scripts',
      'scripts',
    ]);
  });
});

/** One measured visual value: `components` and, when given, `screens`. */
const visualWorkspace = (
  components: { storied: number; tiled: number; baselined: number; matched?: number },
  screens?: { stories: number; tiled: number; baselined: number; matched?: number },
): Measurement['workspaces'][number] => ({
  ...measurement.workspaces[0]!,
  dimensions: {
    ...measurement.workspaces[0]!.dimensions,
    visual: {
      dimension: 'visual',
      state: 'measured',
      components: { total: components.storied, ...components },
      ...(screens === undefined ? {} : { screens }),
    },
  },
});

const COMPLETE = { total: 4, storied: 4, tiled: 4, baselined: 4, matched: 4 };

type MeasuredVisual = Extract<
  Measurement['workspaces'][number]['dimensions']['visual'],
  { state: 'measured' }
>;

/** An app whose four components are complete, with the rest of its Visual value given. */
function appWith(visual: Partial<MeasuredVisual>): Measurement['workspaces'][number] {
  const ws = visualWorkspace(COMPLETE);
  return {
    ...ws,
    dimensions: {
      ...ws.dimensions,
      visual: {
        dimension: 'visual',
        state: 'measured',
        components: COMPLETE,
        ...visual,
      },
    },
  };
}

const routesOf = (total: number) => {
  const state = { own: total, inherited: 0, none: 0 };
  return { total, loading: state, error: state, notFound: state };
};

const visualGap = (kind: GapKind, subject: string): Gap => ({
  id: `${kind}:apps/x:${subject}`,
  workspace: measurement.workspaces[0]!.name,
  dimension: 'visual',
  kind,
  subject,
  title: subject,
});

const withGaps = (
  workspaces: Measurement['workspaces'],
  gaps: Measurement['gaps'],
): Measurement => ({ ...measurement, workspaces, gaps });

const WHOLE: Partial<MeasuredVisual> = {
  routes: routesOf(1),
  boards: [
    {
      stem: '05-screens-x',
      png: true,
      json: true,
      tiles: true,
      console: true,
      screens: true,
    },
  ],
  pageMetadata: {
    metadataBase: true,
    layout: 'app/layout.tsx',
    routes: [{ route: '/a', source: 'own' }],
  },
};
const WHOLE_APP = appWith(WHOLE);
/** What it counts: four components, a route, a board and its `metadataBase`. */
const UNITS = 7;

/** The app each Visual gap is found in, by kind; `null` for a kind of another dimension. */
const VISUAL_GAPS: Record<
  GapKind,
  { ws: Measurement['workspaces'][number]; subject: string } | null
> = {
  'component-incomplete': {
    ws: appWith({ ...WHOLE, components: { ...COMPLETE, tiled: 3, matched: 3 } }),
    subject: 'atoms-x--default',
  },
  'tile-mismatch': {
    ws: appWith({ ...WHOLE, components: { ...COMPLETE, matched: 3 } }),
    subject: 'atoms__desktop__light__atoms-x--default',
  },
  'story-missing': { ws: WHOLE_APP, subject: 'Card' },
  'route-state-missing': { ws: WHOLE_APP, subject: '/a:loading' },
  'metadata-missing': { ws: WHOLE_APP, subject: '/a' },
  'layout-shift': { ws: WHOLE_APP, subject: '/a' },
  'slow-paint': { ws: WHOLE_APP, subject: '/a' },
  'board-incomplete': { ws: WHOLE_APP, subject: '05-screens-x' },
  'metadata-base-missing': { ws: WHOLE_APP, subject: 'app/layout.tsx' },
  'unmeasured-workspace': null,
  'uncovered-file': null,
  'app-unvisited': null,
  'over-ceiling': null,
  'dead-file': null,
  'unused-dependency': null,
  'duplicate-block': null,
  cycle: null,
  'acceptance-missing': null,
  'scenario-not-run': null,
  'route-unvisited': null,
};

describe('visualHeadline', () => {
  it('is the share of storied components and screen stories counted complete', () => {
    // Arrange
    const m = {
      ...measurement,
      workspaces: [
        visualWorkspace({ storied: 4, tiled: 3, baselined: 4, matched: 3 }),
        visualWorkspace(
          { storied: 0, tiled: 0, baselined: 0, matched: 0 },
          { stories: 2, tiled: 2, baselined: 2, matched: 2 },
        ),
      ],
    };

    // Act
    const pct = visualHeadline(m);

    // Assert
    expect(pct).toBe(83.3);
  });

  it('drops a component whose story has a tile-mismatch gap, though tiled and baselined', () => {
    // Arrange
    const m = {
      ...measurement,
      workspaces: [visualWorkspace({ storied: 4, tiled: 4, baselined: 4, matched: 3 })],
    };

    // Act
    const pct = visualHeadline(m);

    // Assert
    expect(pct).toBe(75);
  });

  it('counts tiled and baselined as complete in a measurement from before `matched`', () => {
    // Arrange
    const m = {
      ...measurement,
      workspaces: [visualWorkspace({ storied: 4, tiled: 4, baselined: 3 })],
    };

    // Act
    const pct = visualHeadline(m);

    // Assert
    expect(pct).toBe(75);
  });

  it('counts a component with a story-missing gap, and none that is exempt', () => {
    // Arrange
    const ws = appWith({ components: { ...COMPLETE, total: 6 } });

    // Act
    const pct = visualHeadline(withGaps([ws], [visualGap('story-missing', 'Card')]));

    // Assert
    expect(pct).toBe(80);
  });

  it('counts each route, once however many gaps it has', () => {
    // Arrange
    const ws = appWith({ routes: routesOf(4) });
    const gaps = [
      visualGap('route-state-missing', '/a/[id]:loading'),
      visualGap('route-state-missing', '/a/[id]:error'),
      visualGap('layout-shift', '/a/[id]'),
    ];

    // Act
    const pct = visualHeadline(withGaps([ws], gaps));

    // Assert
    expect(pct).toBe(87.5);
  });

  it('counts the routes of a Pages Router and of an Expo Router too', () => {
    // Arrange
    const { total, error, notFound } = routesOf(2);
    const ws = appWith({
      pagesRoutes: { total, error, notFound },
      expoRoutes: { total, error, notFound },
    });

    // Act
    const pct = visualHeadline(withGaps([ws], [visualGap('layout-shift', '/a')]));

    // Assert
    expect(pct).toBe(87.5);
  });

  it("leaves another workspace's gaps, and another dimension's, out", () => {
    // Arrange
    const ws = appWith({ routes: routesOf(4) });
    const gaps: Gap[] = [
      { ...visualGap('layout-shift', '/a'), workspace: '@gate/other' },
      { ...visualGap('route-unvisited', '/a'), dimension: 'acceptance' },
    ];

    // Act
    const pct = visualHeadline(withGaps([ws], gaps));

    // Assert
    expect(pct).toBe(100);
  });

  it('never rounds up to 100 with a gap left', () => {
    // Arrange
    const ws = appWith({ routes: routesOf(5000) });

    // Act
    const pct = visualHeadline(withGaps([ws], [visualGap('layout-shift', '/a')]));

    // Assert
    expect(pct).toBe(99.9);
  });

  it('is 100 for an app with nothing left to file', () => {
    // Act
    const pct = visualHeadline(withGaps([WHOLE_APP], []));

    // Assert
    expect(pct).toBe(100);
  });

  it.each(Object.entries(VISUAL_GAPS).filter(([, app]) => app !== null))(
    'counts what a %s gap names: exactly one of the whole is left',
    (kind, app) => {
      // Arrange
      const { ws, subject } = app!;
      // A component without a story is counted only for its gap: one more, not one of the seven.
      const whole = kind === 'story-missing' ? UNITS + 1 : UNITS;

      // Act
      const share = visualShare(withGaps([ws], [visualGap(kind as GapKind, subject)]));

      // Assert
      expect(share).toEqual({ part: whole - 1, whole });
    },
  );

  it('counts each story no component or screen holds, once however many variants differ', () => {
    // Arrange
    const m = withGaps(
      [WHOLE_APP],
      [
        visualGap('component-incomplete', 'loose-a--default'),
        visualGap('tile-mismatch', 'atoms__desktop__light__loose-b--default'),
        visualGap('tile-mismatch', 'atoms__desktop__dark__loose-b--default'),
        visualGap('layout-shift', '/a'),
      ],
    );

    // Act
    const share = visualShare(m);

    // Assert
    expect(share).toEqual({ part: UNITS - 1, whole: UNITS + 2 });
  });

  it('counts the open routes of a workspace whose Visual does not apply', () => {
    // Arrange
    const storybook = {
      ...WHOLE_APP,
      name: '@gate/storybook',
      dimensions: {
        ...WHOLE_APP.dimensions,
        visual: {
          dimension: 'visual' as const,
          state: 'not-applicable' as const,
          reason: 'Renders the stories; owns none',
        },
      },
    };
    const gap = { ...visualGap('layout-shift', '/'), workspace: storybook.name };

    // Act
    const share = visualShare(withGaps([WHOLE_APP, storybook], [gap]));

    // Assert
    expect(share).toEqual({ part: UNITS, whole: UNITS + 1 });
  });

  it('stays null where no Visual is measured, whatever gaps the routes have', () => {
    // Arrange
    const unbuilt = {
      ...WHOLE_APP,
      dimensions: {
        ...WHOLE_APP.dimensions,
        visual: {
          dimension: 'visual' as const,
          state: 'unmeasured' as const,
          reason: 'Level 1 builds no Storybook',
        },
      },
    };

    // Act
    const pct = visualHeadline(
      withGaps([unbuilt], [visualGap('route-state-missing', '/a:loading')]),
    );

    // Assert
    expect(pct).toBeNull();
  });

  it("agrees with the committed history's latest point: the bar and the metrics row read one count", () => {
    // Arrange
    const root = path.resolve(import.meta.dirname, '..');
    const committed: Measurement = JSON.parse(
      readFileSync(path.join(root, 'measurement.json'), 'utf8'),
    );
    const points: History['points'] = JSON.parse(
      readFileSync(path.join(root, 'history.json'), 'utf8'),
    ).points;
    const latest = points.find((p) => p.commit === committed.commit);

    // Act
    const pct = visualHeadline(committed);

    // Assert
    expect(latest?.dimensions.visual).toBe(pct);
  });

  it('is null with no story to judge', () => {
    // Arrange
    const m = {
      ...measurement,
      workspaces: [visualWorkspace({ storied: 0, tiled: 0, baselined: 0 })],
    };

    // Act
    const pct = visualHeadline(m);

    // Assert
    expect(pct).toBeNull();
  });
});

describe('historyPoint', () => {
  it("takes Code from the measured workspaces' lines and Health from fallow's score", () => {
    // Arrange & Act
    const point = historyPoint(measurement, { dupPct: 1.6, overCeiling: 3 });

    // Assert
    expect(point).toEqual({
      commit: measurement.commit,
      measuredAt: measurement.measuredAt,
      dimensions: { code: 98.9, visual: 68.5, acceptance: 50, health: 81.4 },
      fallow: {
        score: 81.4,
        grade: 'B',
        dupPct: 1.6,
        crapOver: 19,
        overCeiling: 3,
        deadFiles: measurement.health.dead.files,
      },
    });
  });

  it('gives Code null when no workspace measures it', () => {
    // Arrange
    const unmeasured = {
      ...measurement,
      workspaces: measurement.workspaces.filter(
        (ws) => ws.dimensions.code.state !== 'measured',
      ),
    };

    // Act
    const point = historyPoint(unmeasured, { dupPct: 1.6, overCeiling: 0 });

    // Assert
    expect(point.dimensions.code).toBeNull();
  });

  it('records a level-1 audit’s Code and Visual as null, never 0: it ran no test and built no Storybook', () => {
    // Arrange
    const level1: Measurement = JSON.parse(
      readFileSync(path.join(FIXTURES, 'level-1', 'measurement.json'), 'utf8'),
    );
    const map = { apps: { landing: '.' }, features: {}, localFeatures: [] };

    // Act
    const point = historyPoint(level1, { dupPct: 3.1, overCeiling: 2 }, map);

    // Assert
    expect(point.dimensions).toEqual({
      code: null,
      visual: null,
      acceptance: 100,
      health: 74.2,
    });
  });

  it('gives a Python-only repository no Health headline and no fallow figure but its ceiling and dead files', () => {
    // Arrange: the Python tools' Health block, which has no score, duplication or CRAP.
    const python: Measurement = {
      ...measurement,
      health: {
        penalties: [],
        dead: { files: 2, exports: 7, totalFiles: 5, totalExports: 9 },
        hotspots: [],
        refactorTargets: [],
      },
    };

    // Act
    const point = historyPoint(python, { overCeiling: 2 });

    // Assert
    expect(point.dimensions.health).toBeNull();
    expect(point.fallow).toStrictEqual({ overCeiling: 2, deadFiles: 2 });
  });
});

describe('withPoint', () => {
  it('appends a point for a new commit', () => {
    // Arrange
    const point = {
      ...history.points[1]!,
      commit: 'c'.repeat(40),
      measuredAt: '2026-11-22T10:00:00.000Z',
    };

    // Act
    const next = withPoint(history, point);

    // Assert
    expect(next.points.map((p) => p.commit)).toEqual([
      history.points[0]!.commit,
      history.points[1]!.commit,
      'c'.repeat(40),
    ]);
  });

  it('replaces the point of a commit measured again', () => {
    // Arrange
    const again = { ...history.points[1]!, measuredAt: '2026-11-22T10:00:00.000Z' };

    // Act
    const next = withPoint(history, again);

    // Assert
    expect(next.points).toHaveLength(2);
    expect(next.points[1]?.measuredAt).toBe('2026-11-22T10:00:00.000Z');
  });

  it('starts a history when none is committed', () => {
    // Act
    const next = withPoint(undefined, history.points[0]!);

    // Assert
    expect(next).toEqual({ schema: 1, points: [history.points[0]] });
  });
});

describe('gapCounts', () => {
  it('counts every kind, zero included', () => {
    // Act
    const counts = gapCounts(measurement.gaps);

    // Assert
    expect(counts).toEqual({
      'unmeasured-workspace': 1,
      'uncovered-file': 0,
      'component-incomplete': 1,
      'story-missing': 0,
      'route-state-missing': 0,
      'app-unvisited': 1,
      'board-incomplete': 0,
      'over-ceiling': 0,
      'dead-file': 0,
      'unused-dependency': 0,
      'duplicate-block': 0,
      cycle: 0,
      'acceptance-missing': 0,
      'tile-mismatch': 0,
      'layout-shift': 0,
      'metadata-missing': 0,
      'metadata-base-missing': 0,
      'slow-paint': 0,
      'scenario-not-run': 0,
      'route-unvisited': 0,
    });
  });
});

describe('gapDiff', () => {
  it('names the gaps opened and closed since the committed measurement', () => {
    // Arrange
    const next = [
      measurement.gaps[0]!,
      { ...measurement.gaps[1]!, id: 'story-missing:apps/blog:PostCard' },
    ];

    // Act
    const diff = gapDiff(measurement.gaps, next);

    // Assert
    expect(diff).toEqual({
      opened: ['story-missing:apps/blog:PostCard'],
      closed: [
        'component-incomplete:apps/blog:screens-blog-about--default',
        'app-unvisited:apps/manual',
      ],
    });
  });

  it('opens every gap when nothing is committed yet', () => {
    // Act
    const diff = gapDiff(undefined, measurement.gaps);

    // Assert
    expect(diff.opened).toHaveLength(3);
  });
});

describe('historyPoint without a deployed app', () => {
  it('gives Acceptance null when the measurement holds no deployed app', () => {
    // Arrange
    const packagesOnly = {
      ...measurement,
      workspaces: measurement.workspaces.filter((ws) => ws.category === 'packages'),
    };

    // Act
    const point = historyPoint(packagesOnly, { dupPct: 0, overCeiling: 0 });

    // Assert
    expect(point.dimensions.acceptance).toBeNull();
  });
});
