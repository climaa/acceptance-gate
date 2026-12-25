import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it, vi } from 'vitest';

import {
  type Lane,
  type ParsedFeature,
  parseFeature,
} from '@gate/e2e-kit/suite-integrity';

// The script runs its check at import and exports nothing; what it owns is the
// lane it hands the shared core. Replacing only `runIntegrityCheck` captures that
// lane instead of spawning bddgen and Playwright, and leaves `parseFeature` real
// so the tag rule is fed what the guard would actually parse.
const { runIntegrityCheck } = vi.hoisted(() => ({ runIntegrityCheck: vi.fn() }));
vi.mock('@gate/e2e-kit/suite-integrity', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  runIntegrityCheck,
}));

const WORKSPACE = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let lane: Lane;
let runs: number;

/** The lane's tag rule, which the script defines and the core only calls. */
function checkTags(file: string, feature: ParsedFeature) {
  if (!lane.checkTags) throw new Error('the smoke lane hands the core no tag rule');
  return lane.checkTags(file, feature);
}

beforeAll(async () => {
  await import('../scripts/smoke-integrity.mjs');
  // Read here: the shared preset clears mock calls before every test.
  runs = runIntegrityCheck.mock.calls.length;
  lane = runIntegrityCheck.mock.calls[0]?.[0] as Lane;
});

describe('the smoke lane', () => {
  it('is checked once, against its own config and the acceptance features', () => {
    // Arrange · Act — importing the script is the run.

    // Assert
    expect(runs).toBe(1);
    expect(lane).toMatchObject({
      name: 'smoke-lane',
      workspace: WORKSPACE,
      config: 'playwright.smoke.config.ts',
      featuresDir: 'features/acceptance',
      expected: 25,
      expectedName: 'EXPECTED_SMOKE_SCENARIOS',
    });
  });

  it('expects exactly as many scenarios as carry the tag', () => {
    // Arrange
    const dir = join(WORKSPACE, lane.featuresDir);
    const files = readdirSync(dir).filter((name) => name.endsWith('.feature'));

    // Act
    const tagged = files.flatMap((name) =>
      parseFeature(readFileSync(join(dir, name), 'utf8')).scenarios.filter(({ tags }) =>
        tags.some(({ tag }) => tag === '@smoke'),
      ),
    );

    // Assert
    expect(tagged).toHaveLength(lane.expected!);
  });

  it('takes a scenario of every deployed app, so no app can break unseen', () => {
    // Arrange
    const dir = join(WORKSPACE, lane.featuresDir);
    const smokes = (name: string) =>
      parseFeature(readFileSync(join(dir, `${name}.feature`), 'utf8')).scenarios.some(
        ({ tags }) => tags.some(({ tag }) => tag === '@smoke'),
      );

    // Act
    const apps = ['smoke', 'census', 'manual', 'storybook', 'visual-diff-console'].map(
      smokes,
    );

    // Assert
    expect(apps).toEqual([true, true, true, true, true]);
  });

  it('refuses the tag on a Feature, which would take in every scenario of the file', () => {
    // Arrange
    const feature = parseFeature('@smoke\nFeature: All of it\n\n  Scenario: one\n');

    // Act
    const failures = checkTags('features/acceptance/x.feature', feature);

    // Assert
    expect(failures).toEqual([
      expect.stringMatching(
        /^features\/acceptance\/x\.feature:1 — @smoke on the Feature puts every scenario/,
      ),
    ]);
  });

  it('accepts the tag on a scenario, and a file with none', () => {
    // Arrange
    const tagged = parseFeature('Feature: Some\n\n  @smoke\n  Scenario: one\n');
    const plain = parseFeature('Feature: None\n\n  Scenario: one\n');

    // Act
    const failures = [checkTags('a.feature', tagged), checkTags('b.feature', plain)];

    // Assert
    expect(failures).toEqual([[], []]);
  });
});
