import { describe, expect, it } from 'vitest';

import { withoutWorkspaces } from '@/lib/collect/left-out.ts';

type Reports = Parameters<typeof withoutWorkspaces>[0];

const OWN = 'packages/scoring/src/a.ts';
const COPY = 'packages/logger/src/a.ts';
const both = [{ path: OWN }, { path: COPY }];

/** One row of each kind under a workspace that stays and one that goes. */
const reports = () =>
  ({
    health: {
      health_score: { score: 82.8 },
      file_scores: both,
      hotspots: both,
      targets: both,
      coverage_gaps: { files: both },
      styling_findings: both,
      css_analytics: {
        files: both,
        unreferenced_css_classes: both,
        duplicate_declaration_blocks: [
          { declaration_count: 3, occurrences: both },
          { declaration_count: 4, occurrences: [{ path: OWN }, { path: OWN }] },
        ],
      },
    },
    complexity: { findings: both },
    dead: {
      summary: {
        unused_files: 2,
        unused_exports: 2,
        unused_types: 2,
        unlisted_dependencies: 2,
        circular_dependencies: 2,
      },
      unused_files: both,
      unused_exports: both,
      unused_types: both,
      unused_dependencies: both,
      unused_dev_dependencies: both,
      unused_optional_dependencies: both,
      unlisted_dependencies: [
        { package_name: 'x', imported_from: both },
        { package_name: 'y', imported_from: [{ path: COPY }] },
      ],
      circular_dependencies: [{ files: [COPY] }, { files: [COPY, OWN] }],
    },
    dupesMild: {
      stats: { clone_groups: 2 },
      clone_groups: [
        { line_count: 5, instances: [{ file: COPY }, { file: COPY }] },
        { line_count: 6, instances: [{ file: COPY }, { file: OWN }] },
      ],
    },
  }) as unknown as Reports;

const LEFT = [{ path: 'packages/logger' }];

describe('withoutWorkspaces', () => {
  it('drops every row under a workspace left out, and recounts the dead code', () => {
    // Arrange
    const own = [{ path: OWN }];

    // Act
    const { health, complexity, dead } = withoutWorkspaces(reports(), LEFT);

    // Assert
    expect(health).toMatchObject({
      file_scores: own,
      hotspots: own,
      targets: own,
      coverage_gaps: { files: own },
      styling_findings: own,
      css_analytics: { files: own, unreferenced_css_classes: own },
    });
    expect(complexity.findings).toEqual(own);
    expect(dead).toMatchObject({
      unused_files: own,
      unused_exports: own,
      unused_types: own,
      unused_dependencies: own,
      unused_dev_dependencies: own,
      unused_optional_dependencies: own,
      unlisted_dependencies: [{ package_name: 'x', imported_from: own }],
      summary: {
        unused_files: 1,
        unused_exports: 1,
        unused_types: 1,
        unlisted_dependencies: 1,
      },
    });
  });

  it('keeps a cycle and a copied block that reach a workspace that stays', () => {
    // Arrange & Act
    const { dead, dupesMild } = withoutWorkspaces(reports(), LEFT);

    // Assert
    expect(dead.circular_dependencies).toEqual([{ files: [COPY, OWN] }]);
    expect(dead.summary.circular_dependencies).toBe(1);
    expect(dupesMild.clone_groups.map((group) => group.line_count)).toEqual([6]);
  });

  it('drops a CSS block that no longer repeats', () => {
    // Arrange & Act
    const { health } = withoutWorkspaces(reports(), LEFT);

    // Assert
    const blocks = health.css_analytics?.duplicate_declaration_blocks ?? [];
    expect(blocks.map((block) => block.declaration_count)).toEqual([4]);
  });

  it('leaves the score as fallow says it', () => {
    // Arrange & Act
    const { health } = withoutWorkspaces(reports(), LEFT);

    // Assert
    expect(health.health_score.score).toBe(82.8);
  });

  it('reads a report with no styling and no target', () => {
    // Arrange
    const {
      targets: _t,
      styling_findings: _s,
      css_analytics: _c,
      ...health
    } = reports().health;

    // Act
    const read = withoutWorkspaces({ ...reports(), health }, LEFT);

    // Assert
    expect(read.health).not.toHaveProperty('targets');
    expect(read.health).not.toHaveProperty('css_analytics');
  });

  it('hands the reports back untouched when nothing is left out', () => {
    // Arrange
    const given = reports();

    // Act
    const read = withoutWorkspaces(given, []);

    // Assert
    expect(read).toBe(given);
  });
});
