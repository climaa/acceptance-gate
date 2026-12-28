import type { FallowReports } from './health.ts';

type Health = FallowReports['health'];
type LeftOut = 'file_scores' | 'hotspots' | 'coverage_gaps';

/**
 * fallow's health report with the lists it leaves out when they are empty: no
 * hotspot over a history of one commit, no score in a repository of a file or two,
 * no file in its coverage gaps when every one is reached by a test.
 */
export function withEmptyLists(
  health: Omit<Health, LeftOut> &
    Partial<Pick<Health, 'file_scores' | 'hotspots'>> & {
      coverage_gaps?: Partial<Health['coverage_gaps']>;
    },
): Health {
  return {
    ...health,
    file_scores: health.file_scores ?? [],
    hotspots: health.hotspots ?? [],
    coverage_gaps: { ...health.coverage_gaps, files: health.coverage_gaps?.files ?? [] },
  };
}
