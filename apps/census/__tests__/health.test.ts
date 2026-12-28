import { describe, expect, it } from 'vitest';

import { withEmptyLists } from '@/lib/collect/empty-lists.ts';
import {
  fileFacts,
  repositoryHealth,
  workspaceHealth,
  type FallowReports,
} from '@/lib/collect/health.ts';

/** The fields census reads from fallow 3.36.0's JSON, trimmed to a repository of three files. */
/** Where a styling finding is; these tests only count them. */
const FOUND = { path: 'a.css', line: 1, value: 'selector complexity 5' };

const REPORTS: FallowReports = {
  health: {
    summary: { coverage_model: 'istanbul' },
    health_score: {
      score: 84.8,
      grade: 'B',
      penalties: { dead_files: 1.2, unit_size: 10, complexity: 0, coupling: 1.7 },
    },
    vital_signs: {
      duplication_pct: 1.6,
      counts: { total_files: 991, total_exports: 2289 },
      unit_size_profile: {
        low_risk: 83.7,
        medium_risk: 9.1,
        high_risk: 4.4,
        very_high_risk: 2.8,
      },
      unit_interfacing_profile: {
        low_risk: 97.6,
        medium_risk: 2.3,
        high_risk: 0.1,
        very_high_risk: 0,
      },
    },
    file_scores: [
      {
        path: 'scripts/board.mjs',
        maintainability_index: 60.2,
        crap_max: 240,
        crap_above_threshold: 3,
        total_cognitive: 90,
      },
      {
        path: 'packages/ui/src/atoms/Badge/Badge.tsx',
        maintainability_index: 92.1,
        crap_max: 2,
        crap_above_threshold: 0,
        total_cognitive: 4,
      },
    ],
    hotspots: [{ path: 'scripts/board.mjs', score: 43.9, commits: 13 }],
    targets: [
      {
        path: 'scripts/board.mjs',
        priority: 35,
        effort: 'medium',
        recommendation: 'Remove 5 unused exports to reduce surface area (100% dead)',
      },
    ],
    coverage_gaps: { files: [{ path: 'scripts/board.mjs' }] },
    styling_health: {
      score: 98.7,
      grade: 'A',
      penalties: { duplication: 1, dead_surface: 0.3, broken_references: 0 },
    },
    styling_findings: [
      { ...FOUND, code: 'css-token-drift' },
      { ...FOUND, code: 'css-duplicate-block' },
      { ...FOUND, code: 'css-selector-complexity', sub_kind: 'complex-selector' },
      { ...FOUND, code: 'css-selector-complexity', sub_kind: 'complex-selector' },
      { ...FOUND, code: 'css-selector-complexity', sub_kind: 'important-density' },
    ],
    css_analytics: {
      files: [
        { path: 'a.css', analytics: { important_declarations: 2 } },
        { path: 'b.css', analytics: { important_declarations: 1 } },
      ],
      unreferenced_css_classes: [{ class: 'old', path: 'a.css', line: 9 }],
    },
  },
  complexity: {
    findings: [{ path: 'scripts/board.mjs', name: 'draw', line: 12, cognitive: 32 }],
  },
  dead: {
    summary: {
      unused_files: 2,
      unused_exports: 5,
      unused_types: 1,
      unlisted_dependencies: 1,
      circular_dependencies: 0,
    },
    unused_files: [{ path: 'scripts/old.mjs' }, { path: '.sandcastle/old.mts' }],
    unused_exports: [{ path: 'scripts/board.mjs' }, { path: 'packages/ui/src/index.ts' }],
    unused_dependencies: [],
    unused_dev_dependencies: [],
    unused_optional_dependencies: [],
    circular_dependencies: [],
  },
  boundaries: { boundaries: { configured: false } },
  dupesMild: {
    stats: { duplication_percentage: 1.5931, duplicated_lines: 958, clone_groups: 18 },
    clone_groups: [],
  },
  dupesSemantic: {
    stats: { duplication_percentage: 6.8614, duplicated_lines: 4126, clone_groups: 133 },
  },
  groups: {
    '@gate/ui': {
      score: 89.3,
      grade: 'A',
      penalties: { dead_exports: 0.1, complexity: 0, unit_size: 10, coupling: 0.6 },
    },
    scripts: { score: 72.5, grade: 'B', penalties: {} },
  },
};

describe('repositoryHealth', () => {
  it("carries fallow's score and grade, and every penalty above zero, largest first", () => {
    // Act
    const health = repositoryHealth(REPORTS);

    // Assert
    expect(health).toMatchObject({ score: 84.8, grade: 'B' });
    expect(health.penalties).toEqual([
      { name: 'unit size', points: 10 },
      { name: 'coupling', points: 1.7 },
      { name: 'dead files', points: 1.2 },
    ]);
  });

  it('counts dead code from the dead-code summary', () => {
    // Act
    const health = repositoryHealth(REPORTS);

    // Assert
    expect(health.dead).toEqual({
      files: 2,
      exports: 5,
      types: 1,
      unlistedDeps: 1,
      cycles: 0,
      totalFiles: 991,
      totalExports: 2289,
      boundaries: false,
    });
  });

  it('reads duplication in both modes, rounded to one decimal', () => {
    // Act
    const health = repositoryHealth(REPORTS);

    // Assert
    expect(health.duplication).toEqual({
      semanticPct: 6.9,
      mildPct: 1.6,
      lines: 958,
      groups: 18,
    });
  });

  it('counts styling findings by code and !important declarations from the analytics', () => {
    // Act
    const health = repositoryHealth(REPORTS);

    // Assert
    expect(health.styling).toEqual({
      score: 98.7,
      grade: 'A',
      tokenDrift: 1,
      duplicateBlocks: 1,
      complexSelectors: 2,
      important: 3,
      unusedClasses: 1,
      penalties: [
        { name: 'duplication', points: 1 },
        { name: 'dead surface', points: 0.3 },
        { name: 'broken references', points: 0 },
      ],
    });
  });

  it('plots a hotspot by its commits against its total cognitive complexity', () => {
    // Act
    const health = repositoryHealth(REPORTS);

    // Assert
    expect(health.hotspots).toEqual([
      { path: 'scripts/board.mjs', churn: 13, complexity: 90 },
    ]);
  });

  it("keeps each refactor target with fallow's recommendation", () => {
    // Act
    const health = repositoryHealth(REPORTS);

    // Assert
    expect(health.refactorTargets).toEqual([
      {
        path: 'scripts/board.mjs',
        priority: 35,
        effort: 'medium',
        recommendation: 'Remove 5 unused exports to reduce surface area (100% dead)',
      },
    ]);
  });

  it('reads the profiles in risk order, low to very high', () => {
    // Act
    const health = repositoryHealth(REPORTS);

    // Assert
    expect(health.profiles).toEqual({
      unitSize: [83.7, 9.1, 4.4, 2.8],
      interfacing: [97.6, 2.3, 0.1, 0],
    });
  });

  it('sums the functions at or over CRAP 30 and says the coverage was measured', () => {
    // Act
    const health = repositoryHealth(REPORTS);

    // Assert
    expect(health).toMatchObject({ crapOver30: 3, crapSource: 'measured' });
  });

  it('says CRAP is estimated when fallow had no coverage', () => {
    // Arrange
    const reports = {
      ...REPORTS,
      health: { ...REPORTS.health, summary: { coverage_model: 'static_estimated' } },
    };

    // Act
    const health = repositoryHealth(reports);

    // Assert
    expect(health.crapSource).toBe('estimated');
  });
});

describe('workspaceHealth', () => {
  it('scores a package from its fallow group and counts what falls under its path', () => {
    // Act
    const value = workspaceHealth(REPORTS, { name: '@gate/ui', path: 'packages/ui' });

    // Assert
    expect(value).toEqual({
      dimension: 'health',
      state: 'measured',
      score: 89.3,
      grade: 'A',
      overCeiling: 0,
      deadFiles: 0,
      deadExports: 1,
      refactorTargets: 0,
      // Largest first, the free ones left out.
      penalties: [
        { name: 'unit size', points: 10 },
        { name: 'coupling', points: 0.6 },
        { name: 'dead exports', points: 0.1 },
      ],
    });
  });

  it('scores a pseudo-workspace from its directory group', () => {
    // Act
    const value = workspaceHealth(REPORTS, { name: 'scripts/', path: 'scripts' });

    // Assert
    expect(value).toMatchObject({
      score: 72.5,
      overCeiling: 1,
      deadFiles: 1,
      deadExports: 1,
      refactorTargets: 1,
    });
  });

  it('is not applicable for a workspace fallow scored no file of', () => {
    // Act
    const value = workspaceHealth(REPORTS, {
      name: '@gate/tsconfig',
      path: 'packages/tsconfig',
    });

    // Assert
    expect(value).toEqual({
      dimension: 'health',
      state: 'not-applicable',
      reason: 'No source file for fallow to score',
    });
  });

  it('does not count a sibling whose path only starts the same', () => {
    // Act
    const value = workspaceHealth(
      {
        ...REPORTS,
        groups: {
          ...REPORTS.groups,
          '@gate/u': { score: 90, grade: 'A', penalties: {} },
        },
      },
      { name: '@gate/u', path: 'packages/u' },
    );

    // Assert
    expect(value).toMatchObject({ deadExports: 0 });
  });
});

describe('fileFacts', () => {
  it("gives a workspace's file scores and untested files relative to it", () => {
    // Act
    const facts = fileFacts(REPORTS, 'scripts');

    // Assert
    expect(facts.scores).toEqual(
      new Map([['board.mjs', { maintainability: 60.2, crap: 240 }]]),
    );
    expect(facts.untested).toEqual(new Set(['board.mjs']));
  });
});

describe('withEmptyLists', () => {
  it('reads as none the lists fallow leaves out, so a small repository is measured', () => {
    // Arrange
    const {
      file_scores: _f,
      hotspots: _h,
      coverage_gaps: _g,
      ...health
    } = REPORTS.health;

    // Act
    const measured = repositoryHealth({ ...REPORTS, health: withEmptyLists(health) });

    // Assert
    expect(measured.hotspots).toEqual([]);
    expect(fileFacts({ ...REPORTS, health: withEmptyLists(health) }, '.')).toEqual({
      scores: new Map(),
      untested: new Set(),
    });
  });

  it('reads coverage gaps that name no file as none', () => {
    // Act
    const health = withEmptyLists({ ...REPORTS.health, coverage_gaps: {} });

    // Assert
    expect(health.coverage_gaps).toEqual({ files: [] });
  });

  it('keeps the lists fallow gave', () => {
    // Act
    const health = withEmptyLists(REPORTS.health);

    // Assert
    expect(health).toEqual(REPORTS.health);
  });
});

describe('repositoryHealth edge cases', () => {
  it('ranks hotspots by fallow score, highest first', () => {
    // Arrange
    const reports = {
      ...REPORTS,
      health: {
        ...REPORTS.health,
        hotspots: [
          { path: 'a.mjs', score: 10, commits: 2 },
          { path: 'scripts/board.mjs', score: 43.9, commits: 13 },
        ],
      },
    };

    // Act
    const health = repositoryHealth(reports);

    // Assert
    expect(health.hotspots.map((h) => h.path)).toEqual(['scripts/board.mjs', 'a.mjs']);
  });

  it('gives a hotspot fallow did not score a complexity of zero', () => {
    // Arrange
    const reports = {
      ...REPORTS,
      health: {
        ...REPORTS.health,
        hotspots: [{ path: 'unscored.mjs', score: 1, commits: 1 }],
      },
    };

    // Act
    const health = repositoryHealth(reports);

    // Assert
    expect(health.hotspots).toEqual([{ path: 'unscored.mjs', churn: 1, complexity: 0 }]);
  });

  it('leaves styling out when fallow had no CSS to score', () => {
    // Arrange
    const {
      styling_health: _s,
      styling_findings: _f,
      css_analytics: _c,
      ...rest
    } = REPORTS.health;

    // Act
    const health = repositoryHealth({ ...REPORTS, health: rest });

    // Assert
    expect(health.styling).toBeUndefined();
  });

  it('counts styling with no findings and no analytics as zero', () => {
    // Arrange
    const { styling_findings: _f, css_analytics: _c, ...rest } = REPORTS.health;

    // Act
    const health = repositoryHealth({ ...REPORTS, health: rest });

    // Assert
    expect(health.styling).toMatchObject({ tokenDrift: 0, important: 0 });
  });
});

describe('workspaceHealth at the root of a single-package repository', () => {
  it("takes the repository's own score, as fallow has no group for it", () => {
    // Act
    const value = workspaceHealth(REPORTS, { name: 'app', path: '.' });

    // Assert
    expect(value).toMatchObject({ state: 'measured', score: 84.8, grade: 'B' });
  });

  it('counts every finding, as the root holds every path', () => {
    // Act
    const value = workspaceHealth(REPORTS, { name: 'app', path: '.' });

    // Assert
    expect(value).toMatchObject({
      refactorTargets: REPORTS.health.targets?.length,
      deadFiles: REPORTS.dead.unused_files.length,
      deadExports: REPORTS.dead.unused_exports.length,
    });
  });
});

describe('a repository fallow finds no refactoring target in', () => {
  it('has no targets, as fallow leaves the field out of its report', () => {
    // Arrange
    const { targets: _absent, ...health } = REPORTS.health;

    // Act
    const value = workspaceHealth({ ...REPORTS, health }, { name: 'app', path: '.' });

    // Assert
    expect(value).toMatchObject({ state: 'measured', refactorTargets: 0 });
  });

  it('lists no repository refactor target', () => {
    // Arrange
    const { targets: _absent, ...health } = REPORTS.health;

    // Act
    const value = repositoryHealth({ ...REPORTS, health });

    // Assert
    expect(value.refactorTargets).toEqual([]);
  });
});

describe('workspaceHealth edge cases', () => {
  it('is not applicable when fallow grades outside A–F', () => {
    // Act
    const value = workspaceHealth(
      { ...REPORTS, groups: { '@gate/ui': { score: 50, grade: 'E', penalties: {} } } },
      { name: '@gate/ui', path: 'packages/ui' },
    );

    // Assert
    expect(value.state).toBe('not-applicable');
  });
});
