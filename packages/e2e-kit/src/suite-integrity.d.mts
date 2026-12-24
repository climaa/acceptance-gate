/**
 * `suite-integrity.mjs`, declared for the suites that read it.
 *
 * No workspace that reads it sets `allowJs`, so a `.mjs` file is outside its
 * TypeScript program and a test importing one would be implicitly `any`. A
 * sibling declaration is read as that module's types by name, while the import
 * still resolves to the real `.mjs` at runtime.
 */

export const CONTROL_TAGS: readonly string[];

export interface TagAt {
  tag: string;
  line: number;
}

export interface ParsedFeature {
  featureTags: TagAt[];
  /** `tests`: how many the scenario compiles to, one per `Examples` row. */
  scenarios: { title: string; tags: TagAt[]; tests: number }[];
}

export function parseFeature(text: string): ParsedFeature;

/** `serial`: the lane lets this file carry `@mode:serial` on its Feature. */
export function checkControlTags(
  file: string,
  feature: ParsedFeature,
  serial: boolean,
): string[];

export function checkLaneCoverage(root: string, lanes: readonly string[]): string[];

/** One exact count, over the projects that drive one build of an app. */
export interface BuildCount {
  projects: string[];
  expected: number;
  expectedName: string;
}

export interface ListedSpec {
  file: string;
  title: string;
  tests?: { projectName: string; expectedStatus?: string }[];
}

export type Lane = LaneBase &
  (
    | { expected: number; expectedName: string; counts?: undefined }
    | { counts: BuildCount[]; expected?: undefined; expectedName?: undefined }
  );

interface LaneBase {
  workspace: string;
  config?: string;
  featuresDir: string;
  name: string;
  serialFeatures?: string[];
  checkTags?: (file: string, feature: ParsedFeature) => string[];
  extraChecks?: (specs: ListedSpec[]) => string[];
}

export function runIntegrityCheck(lane: Lane): void;
