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
  scenarios: { title: string; tags: TagAt[] }[];
}

export function parseFeature(text: string): ParsedFeature;

export function checkLaneCoverage(root: string, lanes: readonly string[]): string[];

export interface Lane {
  workspace: string;
  config?: string;
  featuresDir: string;
  expected: number;
  expectedName: string;
  name: string;
  serialFeatures?: string[];
  checkTags?: (file: string, feature: ParsedFeature) => string[];
  extraChecks?: () => string[];
}

export function runIntegrityCheck(lane: Lane): void;
