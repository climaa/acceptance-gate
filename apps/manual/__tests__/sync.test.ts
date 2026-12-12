import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  blankProse,
  duplicates,
  keyDrift,
  scenarioCountDrift,
  stillFileDrift,
  unpublishable,
  validateStills,
} from '@gate/manual-kit';
import { INTROS } from '@/content/intros';
import { MANUAL_PAGES } from '@/lib/allowlist';
import { parseManualPage } from '@/lib/features';
import { PRODUCT } from '@/lib/product';
import { FEATURE_SOURCES } from '@/lib/sources';
import { STILLS } from '@/lib/stills';
import { STILLS_BUDGET_BYTES } from '@/lib/stills-budget';

/**
 * What this guards, and what it deliberately does not.
 *
 * It does not compare rendered pages against their `.feature` sources. It could
 * not: the pages are parsed from those same sources during `next build`, so a
 * changed step changes the page in the same commit and a comparison would be a
 * value against itself. Content drift is structurally impossible here, which is
 * a stronger property than any check.
 *
 * What is possible is the inventory moving without anyone noticing — a scenario
 * added or deleted, a feature renamed out from under the allowlist, a page left
 * with no prose around content that changed. That is what the pins below are
 * for — checked by `@gate/manual-kit`'s guards, which take what this app holds
 * and read no file — and it is the same job `apps/e2e/scripts/suite-integrity.mjs` does for
 * the suite as a whole.
 *
 * Sharpen the point when this fails: the fix is not to update the number. It is
 * to read the page the change lands on and decide whether the prose around it
 * still tells the truth — then update the number.
 */
describe('the allowlist matches the published features', () => {
  it.each(MANUAL_PAGES)('$slug parses from $featurePath', (page) => {
    const feature = parseManualPage(page);

    expect(unpublishable(feature)).toEqual([]);
  });

  it.each(MANUAL_PAGES)(
    '$slug still has exactly $expectedScenarios scenarios',
    (page) => {
      const feature = parseManualPage(page);

      expect(scenarioCountDrift(page.expectedScenarios, feature)).toEqual([]);
    },
  );

  it('gives every page a distinct slug', () => {
    const slugs = MANUAL_PAGES.map((page) => page.slug);

    expect(duplicates(slugs)).toEqual([]);
  });

  it('opens a source for every allowlisted page, and no other', () => {
    const slugs = MANUAL_PAGES.map((page) => page.slug);

    expect(keyDrift(Object.keys(FEATURE_SOURCES), slugs)).toEqual({
      missing: [],
      extra: [],
    });
  });

  // The seam between the two encodings of the same three paths. `lib/sources.ts`
  // holds the literals that are actually opened — they have to be literals or
  // Turbopack traces the whole repository — and `featurePath` here is the label
  // printed when parsing fails. Nothing but this makes them agree, and a
  // `featurePath` that drifted would send a reader to the wrong file with no
  // test going red.
  it.each(MANUAL_PAGES)('$slug reads the file $featurePath names', (page) => {
    const named = readFileSync(join('..', '..', page.featurePath), 'utf8');

    expect(FEATURE_SOURCES[page.slug]).toBe(named);
  });
});

describe('the authored lane covers the routing', () => {
  it.each(MANUAL_PAGES)('$slug has intro prose', (page) => {
    const paragraphs = INTROS[page.slug];

    expect(blankProse(paragraphs)).toEqual([]);
  });

  it('writes prose for no page that does not exist', () => {
    const slugs = MANUAL_PAGES.map((page) => page.slug);

    expect(keyDrift(Object.keys(INTROS), slugs)).toEqual({ missing: [], extra: [] });
  });
});

/**
 * The stills `/start` shows, held to the product and to the disk (#1147's
 * guard on the real product): every file the manifest lists exists, no file
 * under `public/stills/` is left unlisted, each weighs what the manifest says
 * and stays under `STILLS_BUDGET_BYTES`, and each still's callouts are its
 * step's, one to one.
 */
describe('the stills match the tour and the files', () => {
  const PUBLIC = 'public';

  /** Every file under `public/stills/`, as the public path a page loads it by. */
  const stillFiles = (): string[] =>
    readdirSync(join(PUBLIC, 'stills'), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => `/${relative(PUBLIC, join(entry.parentPath, entry.name))}`);

  it('passes the stills validator on the product, under the budget', () => {
    // Arrange: PRODUCT and the committed manifest.

    // Act
    const refusals = validateStills(PRODUCT, STILLS, STILLS_BUDGET_BYTES);

    // Assert
    expect(refusals.map((refusal) => refusal.message)).toEqual([]);
  });

  it('lists every file under public/stills/, and no file that is not there', () => {
    // Arrange
    const files = stillFiles();

    // Act
    const drift = stillFileDrift([STILLS], files);

    // Assert
    expect(drift).toEqual({ missing: [], unlisted: [] });
  });

  it('weighs each file as the manifest says, under the budget', () => {
    // Arrange
    const listed = STILLS.stills.flatMap((still) =>
      (['light', 'dark'] as const).map((theme) => ({
        file: still.files[theme],
        bytes: still.bytes[theme],
      })),
    );

    // Act
    const measured = listed.map(({ file }) => ({
      file,
      bytes: statSync(join(PUBLIC, file)).size,
    }));

    // Assert
    expect(measured).toEqual(listed);
    expect(measured.filter(({ bytes }) => bytes > STILLS_BUDGET_BYTES)).toEqual([]);
  });
});
