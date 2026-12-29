// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { describe, expect, it } from 'vitest';
import { shotSize, shotSources, shotTitle, shotUrl } from '../lib/shots';
import type { Variant } from '../lib/summary';

/**
 * Which of the three PNGs a run actually wrote, and where they are served from.
 *
 * `summary.json` records no file list, so the viewer has to derive it — and a
 * frame pointed at a shot the run never wrote is a broken image where a
 * reviewer expects evidence. The rules here are the producer's own
 * (`packages/visual-diff/src/compare.mjs`), read back.
 */

const REPORT = 'main-2026-08-17__main-2026-08-13';

/** What the producer writes for a row where no pair of shots was compared. */
const NOTHING_COMPARED = {
  overlapDiffPixels: 0,
  marginPixels: 0,
  diffPixels: 0,
  allowedDiffPixels: 0,
} as const;

function variant(overrides: Partial<Variant> & Pick<Variant, 'key' | 'id'>): Variant {
  return {
    tier: 'atoms',
    viewport: 'desktop',
    theme: 'light',
    bucket: 'changed',
    overlapDiffPixels: 4213,
    marginPixels: 0,
    diffPixels: 4213,
    allowedDiffPixels: 292,
    width: 1248,
    height: 469,
    sizeDelta: null,
    violations: [],
    error: null,
    ...overrides,
  };
}

const CHANGED = variant({
  key: 'atoms__desktop__light__atoms-prose--default',
  id: 'atoms-prose--default',
});

describe('a shot URL', () => {
  it('addresses the report route that serves the file', () => {
    const url = shotUrl(REPORT, CHANGED.key, 'diff');

    expect(url).toBe(
      '/api/shots/main-2026-08-17__main-2026-08-13/atoms__desktop__light__atoms-prose--default.diff.png',
    );
  });

  // The route is immutable and same-origin: a data URI would re-send the bytes
  // with every render of the page they are already cached for.
  it('is never a data URI or a foreign host', () => {
    const sources = Object.values(shotSources(REPORT, CHANGED));

    for (const source of sources) {
      expect(source?.startsWith('/api/shots/')).toBe(true);
    }
  });
});

describe('the shots a variant has', () => {
  it('gives a changed variant all three', () => {
    const shots = shotSources(REPORT, CHANGED);

    expect(Object.values(shots).every(Boolean)).toBe(true);
  });

  it('gives an added variant no baseline and no diff', () => {
    const shots = shotSources(
      REPORT,
      variant({
        key: 'atoms__desktop__light__atoms-bucketchip--tones',
        id: 'atoms-bucketchip--tones',
        bucket: 'added',
        ...NOTHING_COMPARED,
      }),
    );

    expect(shots.baseline).toBeUndefined();
    expect(shots.candidate).toBeDefined();
    expect(shots.diff).toBeUndefined();
  });

  it('gives a removed variant no candidate and no diff', () => {
    const shots = shotSources(
      REPORT,
      variant({
        key: 'molecules__desktop__light__molecules-taglist--empty',
        id: 'molecules-taglist--empty',
        tier: 'molecules',
        bucket: 'removed',
        ...NOTHING_COMPARED,
      }),
    );

    expect(shots.baseline).toBeDefined();
    expect(shots.candidate).toBeUndefined();
    expect(shots.diff).toBeUndefined();
  });

  it('gives an errored variant no candidate — the capture produced no PNG', () => {
    const shots = shotSources(
      REPORT,
      variant({
        key: 'atoms__desktop__light__atoms-prose--default',
        id: 'atoms-prose--default',
        bucket: 'errored',
        error: 'Timeout 30000ms exceeded waiting for #storybook-root',
        ...NOTHING_COMPARED,
      }),
    );

    expect(shots.candidate).toBeUndefined();
    expect(shots.diff).toBeUndefined();
  });

  // The differ paints a diff only for a pair that failed its allowance — an
  // a11y variant whose pixels matched has two shots and nothing between them.
  it('gives a variant within its allowance no diff', () => {
    const shots = shotSources(
      REPORT,
      variant({
        key: 'atoms__desktop__light__atoms-badge--tones',
        id: 'atoms-badge--tones',
        bucket: 'a11y',
        overlapDiffPixels: 0,
        diffPixels: 0,
        violations: [{ id: 'color-contrast', nodes: 2 }],
      }),
    );

    expect(shots.baseline).toBeDefined();
    expect(shots.candidate).toBeDefined();
    expect(shots.diff).toBeUndefined();
  });
});

describe('a shot’s size, read off its row', () => {
  it('is the row’s own size for every kind when both sides agree', () => {
    // Act
    const sizes = (['baseline', 'candidate', 'diff'] as const).map((kind) =>
      shotSize(CHANGED, kind),
    );

    // Assert
    expect(sizes).toEqual(Array(3).fill({ width: 1248, height: 469 }));
  });

  it('is each side’s own when the two differ, and the union for the diff', () => {
    // Arrange
    const resized = {
      ...CHANGED,
      width: 1248,
      height: 469,
      sizeDelta: '1248×429 → 1200×469',
    };

    // Act
    const sizes = (['baseline', 'candidate', 'diff'] as const).map((kind) =>
      shotSize(resized, kind),
    );

    // Assert
    expect(sizes).toEqual([
      { width: 1248, height: 429 },
      { width: 1200, height: 469 },
      { width: 1248, height: 469 },
    ]);
  });

  it('is unknown where the row measured nothing, or names sides it cannot read', () => {
    // Arrange
    const unmeasured = { ...CHANGED, width: null, height: null };
    const unreadable = { ...CHANGED, sizeDelta: 'something else' };

    // Act
    const sizes = [shotSize(unmeasured, 'candidate'), shotSize(unreadable, 'baseline')];

    // Assert
    expect(sizes).toEqual([null, null]);
  });
});

describe('shotTitle', () => {
  it('names the cell as viewport and theme for a story with no locale', () => {
    const title = shotTitle('Atoms/Badge · Accent', 'desktop', 'light', 'v1.7.0');

    expect(title).toBe('Atoms/Badge · Accent · desktop/light · v1.7.0');
  });

  it("adds a listed story's locale to the cell, so its two languages are two titles", () => {
    const title = shotTitle('Atoms/Badge · Accent', 'desktop', 'light', 'v1.7.0', 'en');

    expect(title).toBe('Atoms/Badge · Accent · desktop/light/en · v1.7.0');
  });
});
