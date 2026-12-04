/**
 * What a dimension's page shows of the home's figures: the cards that are that
 * dimension's alone, and each shared figure narrowed to its row. Pure, so the
 * page only lays out what this says. The home's pyramid and the gap pills are
 * not here: they exist to compare the dimensions, and a page of one has nothing
 * to compare. Code has a pyramid of its own, its tests by kind.
 */
import type { Dimension } from './measurement.ts';
import type { Overview } from './overview.ts';
import { DIMENSION_LABEL } from './trend.ts';

/** A card that belongs to one dimension and to no other. */
export type OwnSection =
  | 'testPyramid'
  | 'stories'
  | 'states'
  | 'health'
  | 'dead'
  | 'styling'
  | 'hotspots'
  | 'codeCoverage';

const OWN: Record<Dimension, readonly OwnSection[]> = {
  code: ['testPyramid', 'codeCoverage'],
  visual: ['stories', 'states'],
  acceptance: [],
  health: ['health', 'dead', 'styling', 'hotspots'],
};

/** The cards that are this dimension's alone, in the home's order. */
export const ownSections = (dimension: Dimension): readonly OwnSection[] =>
  OWN[dimension];

/** The line under a dimension page's title. */
export const DIMENSION_SUBTITLE: Record<Dimension, string> = {
  code: "What this repository's tests cover, and every Code gap left to file.",
  visual:
    "What this repository's stories, tiles and baselines cover, and every Visual gap left to file.",
  acceptance:
    "What this repository's scenarios cover, and every Acceptance gap left to file.",
  health: "What this repository's code health covers, and every Health gap left to file.",
};

export type NarrowedOverview = Pick<
  Overview,
  'summary' | 'coverage' | 'metrics' | 'trend'
>;

/**
 * The figures every dimension shares, kept to one: its coverage row, its metric
 * rows, its series, and the summary lines that are about it.
 */
export function narrowOverview(
  overview: Overview,
  dimension: Dimension,
): NarrowedOverview {
  return {
    summary: {
      ...overview.summary,
      highlights: overview.summary.highlights.filter(
        (h) => h.tone === dimension || (h.tone === 'alert' && h.about === dimension),
      ),
    },
    coverage: overview.coverage.filter((row) => row.dimension === dimension),
    metrics: overview.metrics.filter((row) => row.of === dimension),
    trend: overview.trend.filter((series) => series.dimension === dimension),
  };
}

/**
 * The gaps checklist `Copy Markdown` hands out, kept to one dimension: its
 * title line and that dimension's section. `gapsMarkdown` writes one `## Label
 * (n)` section per dimension with gaps, so a dimension with none keeps the
 * title alone.
 */
export function narrowMarkdown(markdown: string, dimension: Dimension): string {
  const [head, ...sections] = markdown.trimEnd().split('\n\n## ');
  const own = sections.find((section) =>
    section.startsWith(`${DIMENSION_LABEL[dimension]} (`),
  );
  return [head, ...(own === undefined ? [] : [`## ${own}`])].join('\n\n') + '\n';
}
