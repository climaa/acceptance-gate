/**
 * The run plan of `pnpm census:measure`: which of its stages run at an audit
 * level (CONTEXT.md, _level_). Each stage is something of the measured
 * repository that runs, or a tool reading what one left behind; a stage the
 * plan turns off is skipped, never failed.
 *
 * Level 1 is static: nothing of the repository runs, so every stage is off and
 * fallow reads its files alone. Levels 2 to 4 run the repository's own code, so
 * a repository census does not own is measured at them only inside a container
 * that is not built yet; the plan refuses. This repository, measured outside
 * audit mode, is level 4 with every stage on, as every run was before levels.
 */

export interface Stages {
  /** The turbo tasks another checkout's `test` task depends on. */
  prerequisites: boolean;
  /** Every workspace's vitest suite. */
  suites: boolean;
  /** The V8 coverage the suites' child processes left. */
  processRuns: boolean;
  /** The Storybook build, and the stories, tiles and baselines read beside it. */
  storybook: boolean;
  /** Fallow handed the suites' merged coverage map. */
  fallowCoverage: boolean;
}

export const LEVELS = [1, 2, 3, 4] as const;

const every = (on: boolean): Stages => ({
  prerequisites: on,
  suites: on,
  processRuns: on,
  storybook: on,
  fallowCoverage: on,
});

/** The stages a level runs, or the sentence refusing it. */
export function stagesFor(level: number, audit: boolean): Stages | { refusal: string } {
  if (level === 1) return every(false);
  if (level === 4 && !audit) return every(true);
  return {
    refusal: `level ${level} runs only inside the audit container, which does not exist yet`,
  };
}
