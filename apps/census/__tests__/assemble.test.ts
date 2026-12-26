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
import type { History, Measurement } from '@/lib/measurement.ts';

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
      dimensions: { code: 98.9, visual: 63.8, acceptance: 50, health: 81.4 },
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
