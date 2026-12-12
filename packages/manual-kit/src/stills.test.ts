import { describe, expect, it } from 'vitest';
import type { Product, TourStep } from './product';
import {
  darkBoxDrift,
  stillFileDrift,
  validateStills,
  type Still,
  type StillsManifest,
} from './stills';

/** The budget is the caller's: it is set where the stills were measured. */
const BUDGET = 100_000;

const STEP: TourStep = {
  title: 'Open the console',
  lede: 'It opens on the sets.',
  anchor: { feature: 'visual-diff-console', scenario: 'The console lists the sets' },
  path: '/',
  action: 'See the sets',
  alt: 'The console, listing two sets.',
  narration: 'The console opens on every set.',
  callouts: [
    { label: 'The sets', target: { role: 'table', name: 'Sets' } },
    { label: 'Compare', target: { testId: 'compare' } },
  ],
};

/** A step with no path has no still. */
const PATHLESS: TourStep = { ...STEP, title: 'Nothing to show', path: undefined };

function productWith(
  steps: TourStep[] = [STEP, PATHLESS],
  overrides: Partial<Product> = {},
): Product {
  return {
    slug: 'fixture',
    title: 'Fixture',
    promise: 'Read a fixture.',
    locales: ['en'],
    stillViewport: { width: 1280, height: 820 },
    asks: [],
    pages: [],
    tours: [{ slug: 'start', title: 'Start here', task: 'Walk.', steps }],
    ...overrides,
  };
}

const STILL: Still = {
  id: 'start/1',
  locale: 'en',
  path: '/',
  viewport: { width: 1280, height: 820 },
  files: {
    light: '/stills/fixture/start/1-light.webp',
    dark: '/stills/fixture/start/1-dark.webp',
  },
  bytes: { light: 40_000, dark: 38_000 },
  callouts: [
    { n: 1, box: { x: 0, y: 0, width: 600, height: 400 } },
    { n: 2, box: { x: 1200, y: 780, width: 80, height: 40 } },
  ],
};

function manifestWith(
  stills: Still[] = [STILL],
  overrides: Partial<StillsManifest> = {},
): StillsManifest {
  return {
    schema: 1,
    product: 'fixture',
    takenAt: '2026-12-12T10:00:00Z',
    commit: 'c059eb3c059eb3c059eb3c059eb3c059eb3c059e',
    world: 'sample',
    tools: { playwright: '1.57.0', sharp: '0.34.5' },
    stills,
    ...overrides,
  };
}

/** Every message, which is what a failing run prints. */
const messages = (product: Product, manifest: StillsManifest, budget = BUDGET) =>
  validateStills(product, manifest, budget).map((refusal) => refusal.message);

describe('validateStills', () => {
  it('passes a manifest with one still per step path and locale, its boxes on the edges', () => {
    // Arrange
    const product = productWith();
    const manifest = manifestWith();

    // Act
    const refusals = validateStills(product, manifest, BUDGET);

    // Assert
    expect(refusals).toEqual([]);
  });

  it('refuses a manifest written for another product', () => {
    // Arrange
    const manifest = manifestWith([STILL], { product: 'torn' });

    // Act
    const found = messages(productWith(), manifest);

    // Assert
    expect(found).toEqual([
      'Stills manifest, field product: "torn" is not the product "fixture".',
    ]);
  });

  it('refuses a step with a path that has no still in one of the product locales', () => {
    // Arrange
    const product = productWith([STEP], { locales: ['en', 'es'] });

    // Act
    const found = messages(product, manifestWith());

    // Assert
    expect(found).toEqual([
      'Tour "start", step 1 "Open the console": has a path and no still in es.',
    ]);
  });

  it('refuses a still with no step: past the tour, on a pathless step, an unknown tour or locale', () => {
    // Arrange
    const manifest = manifestWith([
      STILL,
      { ...STILL, id: 'start/2' },
      { ...STILL, id: 'start/3' },
      { ...STILL, id: 'gone/1' },
      { ...STILL, locale: 'es' },
    ]);

    // Act
    const found = messages(productWith(), manifest);

    // Assert
    expect(found).toEqual([
      'Still "start/2" (en): no step of the product has a path for it.',
      'Still "start/3" (en): no step of the product has a path for it.',
      'Still "gone/1" (en): no step of the product has a path for it.',
      'Still "start/1" (es): no step of the product has a path for it.',
    ]);
  });

  it('refuses two stills with one id and locale', () => {
    // Arrange
    const manifest = manifestWith([STILL, STILL]);

    // Act
    const found = messages(productWith(), manifest);

    // Assert
    expect(found).toEqual(['Still "start/1" (en): is listed 2 times.']);
  });

  it("refuses callouts that do not match the step's one to one, in order", () => {
    // Arrange
    const [first, second] = STILL.callouts;
    const manifest = manifestWith([
      { ...STILL, callouts: [first!] },
      { ...STILL, locale: 'es', callouts: [second!, first!] },
    ]);
    const product = productWith([STEP], { locales: ['en', 'es'] });

    // Act
    const found = messages(product, manifest);

    // Assert
    expect(found).toEqual([
      'Still "start/1" (en), field callouts: numbers 1, where the step has 1, 2.',
      'Still "start/1" (es), field callouts: numbers 2, 1, where the step has 1, 2.',
    ]);
  });

  it('refuses a box with no width or height, or one past any edge of the viewport', () => {
    // Arrange
    const box = { x: 10, y: 10, width: 100, height: 100 };
    const manifest = manifestWith([
      {
        ...STILL,
        callouts: [
          { n: 1, box: { ...box, width: 0 } },
          { n: 2, box: { ...box, height: 0 } },
        ],
      },
      {
        ...STILL,
        locale: 'es',
        callouts: [
          { n: 1, box: { ...box, x: -1 } },
          { n: 2, box: { ...box, y: 721 } },
        ],
      },
    ]);
    const product = productWith([STEP], { locales: ['en', 'es'] });

    // Act
    const found = messages(product, manifest);

    // Assert
    expect(found).toEqual([
      'Still "start/1" (en), field callouts[1].box: 0 × 100 at (10, 10) is 0 wide.',
      'Still "start/1" (en), field callouts[2].box: 100 × 0 at (10, 10) is 0 high.',
      'Still "start/1" (es), field callouts[1].box: 100 × 100 at (-1, 10) is not inside the 1280 × 820 viewport.',
      'Still "start/1" (es), field callouts[2].box: 100 × 100 at (10, 721) is not inside the 1280 × 820 viewport.',
    ]);
  });

  it('refuses a viewport other than the product one', () => {
    // Arrange
    const manifest = manifestWith([{ ...STILL, viewport: { width: 1280, height: 900 } }]);

    // Act
    const found = messages(productWith(), manifest);

    // Assert
    expect(found).toEqual([
      'Still "start/1" (en), field viewport: 1280 × 900 is not the product\'s 1280 × 820.',
    ]);
  });

  it('refuses a file over the budget it is passed, in either theme', () => {
    // Arrange
    const manifest = manifestWith([{ ...STILL, bytes: { light: 1_001, dark: 1_000 } }]);

    // Act
    const found = messages(productWith(), manifest, 1_000);

    // Assert
    expect(found).toEqual([
      'Still "start/1" (en), field bytes.light: 1001 bytes is over the budget of 1000.',
    ]);
  });
});

describe('darkBoxDrift', () => {
  it('passes dark boxes within 1 px of the light ones', () => {
    // Arrange
    const dark = STILL.callouts.map(({ n, box }) => ({
      n,
      box: { x: box.x + 1, y: box.y - 1, width: box.width + 1, height: box.height - 1 },
    }));

    // Act
    const refusals = darkBoxDrift(STILL, dark);

    // Assert
    expect(refusals).toEqual([]);
  });

  it('refuses a dark box more than 1 px from the light one, and a callout dark lacks', () => {
    // Arrange
    const [first] = STILL.callouts;
    const dark = [{ n: 1, box: { ...first!.box, y: first!.box.y + 2 } }];

    // Act
    const found = darkBoxDrift(STILL, dark).map((refusal) => refusal.message);

    // Assert
    expect(found).toEqual([
      'Still "start/1" (en), field callouts[1].box: dark 600 × 400 at (0, 2) is more than 1 px from light 600 × 400 at (0, 0).',
      'Still "start/1" (en), field callouts[2].box: has no box in dark.',
    ]);
  });
});

describe('stillFileDrift', () => {
  it('passes when every listed file is present and nothing else is', () => {
    // Arrange
    const files = [
      '/stills/fixture/start/1-dark.webp',
      '/stills/fixture/start/1-light.webp',
    ];

    // Act
    const drift = stillFileDrift([manifestWith()], files);

    // Assert
    expect(drift).toEqual({ missing: [], unlisted: [] });
  });

  it('names a listed file that is absent and a present file no manifest lists', () => {
    // Arrange
    const files = [
      '/stills/fixture/start/1-light.webp',
      '/stills/fixture/start/9-light.webp',
    ];

    // Act
    const drift = stillFileDrift([manifestWith()], files);

    // Assert
    expect(drift).toEqual({
      missing: ['/stills/fixture/start/1-dark.webp'],
      unlisted: ['/stills/fixture/start/9-light.webp'],
    });
  });
});
