/**
 * fallow's reports without the workspaces a child leaves to its parent to measure
 * (`core-packages.ts`): every row under one of them, and the counts those rows make.
 *
 * What fallow computes over the whole repository stays as it says it: its scores,
 * its duplication percentages and the totals a count is read against. Its own
 * `--workspace '!name'` would leave those out too, and drops `scripts/` and
 * `.sandcastle/` with them, which belong to no package.
 */
import type { Workspace } from '../measurement.ts';
import { holds } from '../workspace-path.ts';
import type { DeadReport } from './dead-code.ts';
import type { FallowReports } from './health.ts';

type Path = { path: string };
type Reports = Omit<FallowReports, 'dead'> & {
  dead: Omit<FallowReports['dead'], keyof DeadReport> & DeadReport;
};

/** `css` with the rows `kept` says no to gone; a block repeated in one place is no repeat. */
function keptCss(
  css: NonNullable<Reports['health']['css_analytics']>,
  kept: (item: Path) => boolean,
): Reports['health']['css_analytics'] {
  const { files, duplicate_declaration_blocks: blocks, ...rest } = css;
  return {
    ...rest,
    files: files.filter(kept),
    unreferenced_css_classes: css.unreferenced_css_classes?.filter(kept),
    duplicate_declaration_blocks: blocks
      ?.map((block) => ({ ...block, occurrences: block.occurrences.filter(kept) }))
      .filter((block) => block.occurrences.length > 1),
  };
}

function keptDead(dead: Reports['dead'], kept: (item: Path) => boolean): Reports['dead'] {
  const rows = {
    unused_files: dead.unused_files.filter(kept),
    unused_exports: dead.unused_exports.filter(kept),
    unused_types: dead.unused_types.filter(kept),
    unlisted_dependencies: dead.unlisted_dependencies
      .map((d) => ({ ...d, imported_from: d.imported_from.filter(kept) }))
      .filter((d) => d.imported_from.length > 0),
    circular_dependencies: dead.circular_dependencies.filter((cycle) =>
      cycle.files.some((path) => kept({ path })),
    ),
  };
  return {
    ...dead,
    ...rows,
    unused_dependencies: dead.unused_dependencies.filter(kept),
    unused_dev_dependencies: dead.unused_dev_dependencies.filter(kept),
    unused_optional_dependencies: dead.unused_optional_dependencies.filter(kept),
    summary: {
      ...dead.summary,
      unused_files: rows.unused_files.length,
      unused_exports: rows.unused_exports.length,
      unused_types: rows.unused_types.length,
      unlisted_dependencies: rows.unlisted_dependencies.length,
      circular_dependencies: rows.circular_dependencies.length,
    },
  };
}

type SuiteReport = {
  numTotalTests: number;
  testResults?: { name: string; assertionResults?: unknown[] }[];
};

/**
 * A vitest report without the test files under `workspaces`. The scripts share one
 * suite with a child's own `tools/`, so leaving a workspace out does not leave its
 * tests out of the run. A report that lists no files is returned as it came.
 */
export function ownTests(
  report: SuiteReport,
  workspaces: readonly Pick<Workspace, 'path'>[],
  root: string,
): SuiteReport {
  if (workspaces.length === 0 || report.testResults === undefined) return report;
  const testResults = report.testResults.filter(
    ({ name }) => !workspaces.some((ws) => holds(`${root}/${ws.path}`, name)),
  );
  return {
    ...report,
    testResults,
    numTotalTests: testResults.reduce(
      (sum, file) => sum + (file.assertionResults?.length ?? 0),
      0,
    ),
  };
}

export function withoutWorkspaces(
  reports: Reports,
  workspaces: readonly Pick<Workspace, 'path'>[],
): Reports {
  if (workspaces.length === 0) return reports;
  const kept = ({ path }: Path) => !workspaces.some((ws) => holds(ws.path, path));
  const { health, complexity, dead, dupesMild } = reports;
  return {
    ...reports,
    health: {
      ...health,
      file_scores: health.file_scores.filter(kept),
      hotspots: health.hotspots.filter(kept),
      ...(health.targets && { targets: health.targets.filter(kept) }),
      coverage_gaps: { files: health.coverage_gaps.files.filter(kept) },
      ...(health.styling_findings && {
        styling_findings: health.styling_findings.filter(kept),
      }),
      ...(health.css_analytics && { css_analytics: keptCss(health.css_analytics, kept) }),
    },
    complexity: { findings: complexity.findings.filter(kept) },
    dead: keptDead(dead, kept),
    dupesMild: {
      ...dupesMild,
      clone_groups: dupesMild.clone_groups.filter((group) =>
        group.instances.some(({ file }) => kept({ path: file })),
      ),
    },
  };
}
