import vm from 'node:vm';

import { describe, expect, it } from 'vitest';

import { PINNED_NOW_ISO, PINNED_TIMEZONE } from '../determinism.mjs';
import {
  ABSENT_TAG,
  MOBILE_ABSENT_TAG,
  UNMEASURED_TAG,
  COLOR_SCHEME_GLOBAL,
  DETERMINISM,
  LEDGER,
  LOCALE_GLOBAL,
  VIEWPORTS,
} from '../policy.mjs';
import {
  ERROR_OVERLAY_EXPRESSION,
  STORY_PHASES_EXPRESSION,
  SanityError,
  afterShot,
  buildStoryUrl,
  captureAll,
  collectLedger,
  drainQueue,
  ensureViewport,
  fontCheckSpec,
  fontsLoadCheckExpression,
  isLoopbackUrl,
  isZeroSizeError,
  filterNeedles,
  localeSanity,
  matchesFilter,
  pngSize,
  shotResult,
  stableWaitMs,
  themeSanity,
  traceBudgetMs,
  traceNodes,
  viewportSanity,
} from '../capture.mjs';

const STORY_ID = 'atoms-button--primary';
const BASE_URL = 'http://127.0.0.1:41234';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** The IHDR chunk's own length prefix: thirteen bytes of header follow the name. */
const IHDR_LENGTH = [0, 0, 0, 13];
/** `IHDR` in ASCII — the first chunk of every PNG, and the one carrying the size. */
const IHDR = [0x49, 0x48, 0x44, 0x52];
/** Width and height open the IHDR data, four bytes each. */
const WIDTH_OFFSET = PNG_SIGNATURE.length + IHDR_LENGTH.length + IHDR.length;

/** A story as `index.json` writes it, narrowed to the two fields `--filter` reads. */
const story = (overrides = {}) => ({
  id: STORY_ID,
  title: 'Atoms/Button',
  ...overrides,
});

/** A stand-in for a pooled page: `ensureViewport` needs nothing else off a real one. */
const fakePage = () => {
  /** @type {{ width: number, height: number }[]} */
  const resizes = [];

  return {
    resizes,
    setViewportSize: async (size) => {
      resizes.push(size);
    },
  };
};

/** A stand-in for the browser `captureAll` is handed, recording what the run asks of
 *  its context. `playwright` never enters the suite; the injected browser is the seam,
 *  and with no variants to shoot nothing past `newPage` is ever reached. */
const fakeBrowser = () => {
  /** @type {{ options: Record<string, unknown>, initScripts: string[] }[]} */
  const contexts = [];

  return {
    contexts,
    newContext: async (options) => {
      const context = { options, initScripts: [] };
      contexts.push(context);

      return {
        addInitScript: async (source) => {
          context.initScripts.push(source);
        },
        route: async () => {},
        newPage: async () => fakePage(),
        close: async () => {},
      };
    },
  };
};

describe('buildStoryUrl', () => {
  it('navigates the preview iframe directly, never the manager shell', () => {
    // Act
    const url = buildStoryUrl(BASE_URL, { id: STORY_ID, theme: 'light' });

    // Assert
    expect(url.startsWith(`${BASE_URL}/iframe.html?`)).toBe(true);
  });

  it('leaves the globals colon literal — percent-encoding drops the parameter', () => {
    // Act
    const url = buildStoryUrl(BASE_URL, { id: STORY_ID, theme: 'dark' });

    // Assert
    expect(url).toContain(`globals=${COLOR_SCHEME_GLOBAL}:dark`);
  });

  it('names the global from policy rather than restating it', () => {
    // Act
    const url = buildStoryUrl(BASE_URL, { id: STORY_ID, theme: 'dark' });

    // Assert
    expect(url).not.toContain('theme:dark');
  });

  it('carries the story id', () => {
    // Act
    const url = buildStoryUrl(BASE_URL, { id: STORY_ID, theme: 'light' });

    // Assert
    expect(url).toContain(`id=${STORY_ID}`);
  });

  it('tolerates a base url with a trailing slash', () => {
    // Act
    const url = buildStoryUrl(`${BASE_URL}/`, { id: STORY_ID, theme: 'light' });

    // Assert
    expect(url).not.toContain('//iframe.html');
  });

  it("sets a listed story's locale as a second global beside the theme", () => {
    // Act
    const url = buildStoryUrl(BASE_URL, { id: STORY_ID, theme: 'dark', locale: 'es' });

    // Assert
    expect(url).toContain(`globals=${COLOR_SCHEME_GLOBAL}:dark;${LOCALE_GLOBAL}:es`);
  });

  it('sets no locale global for a story with no locale, so its URL is the one it had', () => {
    // Act
    const url = buildStoryUrl(BASE_URL, { id: STORY_ID, theme: 'dark' });

    // Assert
    expect(url).toBe(
      `${BASE_URL}/iframe.html?id=${STORY_ID}&globals=${COLOR_SCHEME_GLOBAL}:dark`,
    );
  });
});

describe('matchesFilter', () => {
  it('keeps every story when no filter was given', () => {
    // Act
    const kept = matchesFilter(undefined, story());

    // Assert
    expect(kept).toBe(true);
  });

  it('matches a substring of the id', () => {
    // Act
    const kept = matchesFilter('button--pri', story());

    // Assert
    expect(kept).toBe(true);
  });

  it('matches a substring of the title', () => {
    // Act
    const kept = matchesFilter('atoms/', story());

    // Assert
    expect(kept).toBe(true);
  });

  it('ignores case on both sides', () => {
    // Act
    const kept = matchesFilter('BuTtOn', story({ id: 'atoms-BUTTON--primary' }));

    // Assert
    expect(kept).toBe(true);
  });

  it('rejects a story matching neither field', () => {
    // Act
    const kept = matchesFilter('postcard', story());

    // Assert
    expect(kept).toBe(false);
  });

  it('matches on the id alone when the story carries no title', () => {
    // Act
    const kept = matchesFilter('button', { id: STORY_ID });

    // Assert
    expect(kept).toBe(true);
  });

  it('keeps every story for an empty filter — `--filter=` is not "match nothing"', () => {
    // Act
    const kept = matchesFilter('', story());

    // Assert
    expect(kept).toBe(true);
  });

  // Several filters are a union, not an intersection: a reviewer who ticked Button and
  // Badge means both, and no story is ever both at once — an intersection would capture
  // nothing every time.
  it('keeps a story matching any one of several filters', () => {
    // Act
    const kept = matchesFilter(['molecules-card', 'atoms-button'], story());

    // Assert
    expect(kept).toBe(true);
  });

  it('rejects a story matching none of several filters', () => {
    // Act
    const kept = matchesFilter(['molecules-card', 'organisms-table'], story());

    // Assert
    expect(kept).toBe(false);
  });

  it('keeps every story for an empty list — nothing ticked is not "capture nothing"', () => {
    // Act
    const kept = matchesFilter([], story());

    // Assert
    expect(kept).toBe(true);
  });

  it('ignores the blanks in a list', () => {
    // Act
    const kept = matchesFilter(['', '   ', 'button'], story());

    // Assert
    expect(kept).toBe(true);
  });

  // The seam between the two fields is not a place a match may span: `--primaryAtoms`
  // exists in neither the id nor the title, and only in the two glued together.
  it('never matches across the join between id and title', () => {
    // Act
    const kept = matchesFilter('primaryatoms', story());

    // Assert
    expect(kept).toBe(false);
  });
});

describe('filterNeedles', () => {
  it.each([
    [undefined, []],
    ['', []],
    ['   ', []],
    ['Button', ['button']],
    [
      ['Button', 'Badge'],
      ['button', 'badge'],
    ],
    [[], []],
  ])('reads %j as %j', (filter, needles) => {
    // Act & Assert
    expect(filterNeedles(filter)).toEqual(needles);
  });
});

describe('drainQueue', () => {
  it('hands every item to exactly one worker', async () => {
    // Arrange
    const items = Array.from({ length: 10 }, (_, index) => index);
    /** @type {number[]} */ const handled = [];

    // Act
    await drainQueue(items, ['a', 'b', 'c', 'd'], async (_worker, item) => {
      handled.push(item);
      return item;
    });

    // Assert
    expect(handled.slice().sort((a, b) => a - b)).toEqual(items);
  });

  it('returns results in item order, not completion order', async () => {
    // Arrange
    const items = [0, 1, 2, 3, 4, 5];
    // The first item finishes last: a queue that appended results as they landed
    // would report the whole run against the wrong variants.
    const handle = async (/** @type {string} */ _worker, /** @type {number} */ item) => {
      await new Promise((done) => setTimeout(done, item === 0 ? 20 : 0));
      return `#${item}`;
    };

    // Act
    const results = await drainQueue(items, ['a', 'b'], handle);

    // Assert
    expect(results).toEqual(items.map((item) => `#${item}`));
  });

  it('runs no more than one item per worker at a time', async () => {
    // Arrange
    const items = Array.from({ length: 12 }, (_, index) => index);
    let inFlight = 0;
    let peak = 0;

    // Act
    await drainQueue(items, ['a', 'b', 'c', 'd'], async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((done) => setTimeout(done, 1));
      inFlight -= 1;
    });

    // Assert
    expect(peak).toBe(4);
  });

  it('spreads the queue across every worker rather than draining it on one', async () => {
    // Arrange
    const items = Array.from({ length: 12 }, (_, index) => index);
    /** @type {string[]} */ const usedBy = [];

    // Act
    await drainQueue(items, ['a', 'b', 'c', 'd'], async (worker) => {
      usedBy.push(worker);
      await new Promise((done) => setTimeout(done, 1));
    });

    // Assert
    expect(new Set(usedBy)).toEqual(new Set(['a', 'b', 'c', 'd']));
  });

  it('handles fewer items than workers', async () => {
    // Act
    const results = await drainQueue([1], ['a', 'b', 'c', 'd'], async (_w, item) => item);

    // Assert
    expect(results).toEqual([1]);
  });

  it('returns nothing for an empty queue', async () => {
    // Act
    const results = await drainQueue([], ['a'], async () => 'never');

    // Assert
    expect(results).toEqual([]);
  });

  it('refuses a pool with no workers rather than hanging on a full queue', async () => {
    // Act & Assert
    await expect(drainQueue([1, 2], [], async () => 'never')).rejects.toThrow(/worker/);
  });
});

describe('ensureViewport', () => {
  it('resizes the page to the policy size for the named viewport', async () => {
    // Arrange
    const page = fakePage();

    // Act
    await ensureViewport(page, 'mobile');

    // Assert
    expect(page.resizes).toEqual([VIEWPORTS.mobile]);
  });

  it('does not resize twice for the same viewport on the same page', async () => {
    // Arrange
    const page = fakePage();

    // Act
    await ensureViewport(page, 'desktop');
    await ensureViewport(page, 'desktop');

    // Assert
    expect(page.resizes).toHaveLength(1);
  });

  it('resizes again when the same page switches viewport', async () => {
    // Arrange
    const page = fakePage();

    // Act
    await ensureViewport(page, 'desktop');
    await ensureViewport(page, 'mobile');

    // Assert
    expect(page.resizes).toEqual([VIEWPORTS.desktop, VIEWPORTS.mobile]);
  });

  it('caches per page, so one worker’s resize never satisfies another’s', async () => {
    // Arrange
    // The bug this guards: a shared cache lets page B skip its own resize because
    // page A already applied that viewport, and B shoots "mobile" at 1280.
    const first = fakePage();
    const second = fakePage();

    // Act
    await ensureViewport(first, 'mobile');
    await ensureViewport(second, 'mobile');

    // Assert
    expect(second.resizes).toEqual([VIEWPORTS.mobile]);
  });

  it('throws on a viewport outside the matrix rather than shooting at the last size', async () => {
    // Arrange
    const page = fakePage();

    // Act & Assert
    await expect(ensureViewport(page, 'tablet')).rejects.toThrow(/tablet/);
  });
});

/** A PNG whose IHDR says `width × height` and whose pixel data is one filler byte, so
 *  two shots of the same size can still differ byte-wise. No decoder is involved: the
 *  gates read geometry out of the header and compare the rest for equality. */
const png = (width, height, filler = 0) => {
  // Zeroes hold the place of the width and height, written through the view below.
  const sizeBytes = new Array(8).fill(0);
  const bytes = new Uint8Array([
    ...PNG_SIGNATURE,
    ...IHDR_LENGTH,
    ...IHDR,
    ...sizeBytes,
    filler,
  ]);

  const header = new DataView(bytes.buffer);
  header.setUint32(WIDTH_OFFSET, width);
  header.setUint32(WIDTH_OFFSET + 4, height);

  return bytes;
};

/** A capture result as `captureAll` returns it, narrowed to what the gates read. */
const shot = (overrides = {}) => ({
  id: STORY_ID,
  tier: 'templates',
  viewport: 'desktop',
  theme: 'light',
  bytes: png(1280, 800),
  ...overrides,
});

/** The light/dark pair of one story at one viewport, differing in their pixel bytes
 *  unless `identical` says the theme wiring is dead. */
const themePair = (overrides = {}, { identical = false } = {}) => [
  shot({ theme: 'light', bytes: png(1280, 800, 1), ...overrides }),
  shot({ theme: 'dark', bytes: png(1280, 800, identical ? 1 : 2), ...overrides }),
];

describe('pngSize', () => {
  it('reads the size out of the IHDR', () => {
    // Act
    const size = pngSize(png(390, 844));

    // Assert
    expect(size).toEqual({ width: 390, height: 844 });
  });

  it('returns null for bytes that are not a PNG', () => {
    // Act
    const size = pngSize(new Uint8Array(32));

    // Assert
    expect(size).toBeNull();
  });

  it('returns null for a buffer too short to hold an IHDR', () => {
    // Act
    const size = pngSize(png(390, 844).slice(0, 20));

    // Assert
    expect(size).toBeNull();
  });

  it('returns null when the first chunk after the signature is not the IHDR', () => {
    // Arrange
    const bytes = png(390, 844);
    bytes[PNG_SIGNATURE.length + IHDR_LENGTH.length] = 0x58;

    // Act
    const size = pngSize(bytes);

    // Assert
    expect(size).toBeNull();
  });

  it('returns null when nothing was captured', () => {
    // Act
    const size = pngSize(null);

    // Assert
    expect(size).toBeNull();
  });
});

describe('themeSanity', () => {
  it('passes when a story renders differently in the two themes', () => {
    // Arrange
    const shots = themePair();

    // Act & Assert
    expect(() => themeSanity(shots)).not.toThrow();
  });

  it('trips when every light/dark pair came back byte-identical', () => {
    // Arrange
    const shots = [
      ...themePair({ id: 'a' }, { identical: true }),
      ...themePair({ id: 'b' }, { identical: true }),
    ];

    // Act & Assert
    expect(() => themeSanity(shots)).toThrow(SanityError);
  });

  it('passes when one pair differs — a theme-neutral component is not a broken gate', () => {
    // Arrange
    const shots = [
      ...themePair({ id: 'a' }, { identical: true }),
      ...themePair({ id: 'b' }),
    ];

    // Act & Assert
    expect(() => themeSanity(shots)).not.toThrow();
  });

  it('passes when the run captured no light/dark pair at all', () => {
    // Arrange
    // `--filter` can narrow a run to one theme; there is then nothing to prove.
    const shots = [shot({ theme: 'light' })];

    // Act & Assert
    expect(() => themeSanity(shots)).not.toThrow();
  });

  it('pairs within one viewport, never across two', () => {
    // Arrange
    const shots = [
      shot({ theme: 'light', viewport: 'desktop', bytes: png(1280, 800, 1) }),
      shot({ theme: 'dark', viewport: 'mobile', bytes: png(390, 844, 1) }),
    ];

    // Act & Assert
    expect(() => themeSanity(shots)).not.toThrow();
  });

  it('ignores a shot that captured nothing, rather than reading it as a match', () => {
    // Arrange
    const shots = [shot({ theme: 'light' }), shot({ theme: 'dark', bytes: null })];

    // Act & Assert
    expect(() => themeSanity(shots)).not.toThrow();
  });

  it('names the theme global, so the reader knows where to look', () => {
    // Arrange
    const shots = themePair({}, { identical: true });

    // Act & Assert
    expect(() => themeSanity(shots)).toThrow(new RegExp(COLOR_SCHEME_GLOBAL));
  });

  it('pairs within one locale, so two locales do not collapse into one theme cell', () => {
    // Arrange
    // Identical across themes in `en` and in `es`: had the locales shared one set,
    // the second `light` would have overwritten the first and the dead wiring
    // would hide behind a set that differs only by language.
    const shots = [
      shot({ locale: 'en', theme: 'light', bytes: png(1280, 800, 1) }),
      shot({ locale: 'en', theme: 'dark', bytes: png(1280, 800, 1) }),
      shot({ locale: 'es', theme: 'light', bytes: png(1280, 800, 2) }),
      shot({ locale: 'es', theme: 'dark', bytes: png(1280, 800, 2) }),
    ];

    // Act & Assert
    expect(() => themeSanity(shots)).toThrow(SanityError);
  });
});

/** One story at one viewport and theme in two locales, differing in their pixel
 *  bytes unless `identical` says the locale wiring is dead. */
const localePair = (overrides = {}, { identical = false } = {}) => [
  shot({ locale: 'en', bytes: png(1280, 800, 1), ...overrides }),
  shot({ locale: 'es', bytes: png(1280, 800, identical ? 1 : 2), ...overrides }),
];

describe('localeSanity', () => {
  it('passes when a listed story renders differently in two locales', () => {
    // Arrange
    const shots = localePair();

    // Act & Assert
    expect(() => localeSanity(shots)).not.toThrow();
  });

  it('trips when every locale pair came back byte-identical', () => {
    // Arrange
    const shots = [
      ...localePair({ id: 'a' }, { identical: true }),
      ...localePair({ id: 'b' }, { identical: true }),
    ];

    // Act & Assert
    expect(() => localeSanity(shots)).toThrow(SanityError);
  });

  it('passes when no story was captured in more than one locale', () => {
    // Arrange
    // The parent lists no story, and an unlisted shot carries no locale at all.
    const shots = [...themePair()];

    // Act & Assert
    expect(() => localeSanity(shots)).not.toThrow();
  });

  it('pairs within one theme, never across two', () => {
    // Arrange
    const shots = [
      shot({ locale: 'en', theme: 'light', bytes: png(1280, 800, 1) }),
      shot({ locale: 'es', theme: 'dark', bytes: png(1280, 800, 1) }),
    ];

    // Act & Assert
    expect(() => localeSanity(shots)).not.toThrow();
  });

  it('names the locale global, so the reader knows where to look', () => {
    // Arrange
    const shots = localePair({}, { identical: true });

    // Act & Assert
    expect(() => localeSanity(shots)).toThrow(new RegExp(LOCALE_GLOBAL));
  });
});

describe('viewportSanity', () => {
  it('passes when the mobile shot is narrower than its desktop sibling', () => {
    // Arrange
    const shots = [
      shot({ viewport: 'desktop', bytes: png(1280, 800) }),
      shot({ viewport: 'mobile', bytes: png(390, 844) }),
    ];

    // Act & Assert
    expect(() => viewportSanity(shots)).not.toThrow();
  });

  it('trips when a "mobile" shot came back at the desktop width', () => {
    // Arrange
    const shots = [
      shot({ viewport: 'desktop', bytes: png(1280, 800) }),
      shot({ viewport: 'mobile', bytes: png(1280, 844) }),
    ];

    // Act & Assert
    expect(() => viewportSanity(shots)).toThrow(SanityError);
  });

  it('trips when the mobile shot is wider than the desktop one', () => {
    // Arrange
    const shots = [
      shot({ viewport: 'desktop', bytes: png(390, 800) }),
      shot({ viewport: 'mobile', bytes: png(1280, 844) }),
    ];

    // Act & Assert
    expect(() => viewportSanity(shots)).toThrow(SanityError);
  });

  it('passes when no story was captured at mobile at all', () => {
    // Arrange
    // Atoms and molecules are desktop-only, so an atoms-scoped run has no pair.
    const shots = [shot({ tier: 'atoms', viewport: 'desktop' })];

    // Act & Assert
    expect(() => viewportSanity(shots)).not.toThrow();
  });

  it('passes when one pair reflowed — the others may legitimately not', () => {
    // Arrange
    const shots = [
      shot({ id: 'a', viewport: 'desktop', bytes: png(1280, 800) }),
      shot({ id: 'a', viewport: 'mobile', bytes: png(1280, 844) }),
      shot({ id: 'b', viewport: 'desktop', bytes: png(1280, 800) }),
      shot({ id: 'b', viewport: 'mobile', bytes: png(390, 844) }),
    ];

    // Act & Assert
    expect(() => viewportSanity(shots)).not.toThrow();
  });

  it('pairs within one theme, never across two', () => {
    // Arrange
    const shots = [
      shot({ theme: 'light', viewport: 'desktop', bytes: png(390, 800) }),
      shot({ theme: 'dark', viewport: 'mobile', bytes: png(1280, 844) }),
    ];

    // Act & Assert
    expect(() => viewportSanity(shots)).not.toThrow();
  });

  it('ignores a pair whose shot has no readable size', () => {
    // Arrange
    const shots = [
      shot({ viewport: 'desktop', bytes: png(1280, 800) }),
      shot({ viewport: 'mobile', bytes: null }),
    ];

    // Act & Assert
    expect(() => viewportSanity(shots)).not.toThrow();
  });

  it('names a story whose mobile shot did not narrow', () => {
    // Arrange
    const shots = [
      shot({ viewport: 'desktop', bytes: png(1280, 800) }),
      shot({ viewport: 'mobile', bytes: png(1280, 844) }),
    ];

    // Act & Assert
    expect(() => viewportSanity(shots)).toThrow(new RegExp(STORY_ID));
  });
});

describe('isZeroSizeError', () => {
  // Playwright words the same failure differently across the element-handle and the
  // locator paths, so the classifier matches a set of spellings rather than one.
  it.each([
    ['the element-handle wording', 'elementHandle.screenshot: Node has 0 size.'],
    ['the locator wording', 'locator.screenshot: Element is not visible'],
    [
      'a wait that timed out on visibility',
      'locator.screenshot: Timeout 30000ms exceeded.\n  - waiting for element to be visible',
    ],
  ])('recognises %s', (_label, message) => {
    // Act
    const zeroSize = isZeroSizeError(new Error(message));

    // Assert
    expect(zeroSize).toBe(true);
  });

  it('does not claim an unrelated browser failure was a zero-size element', () => {
    // Act
    const zeroSize = isZeroSizeError(new Error('page.goto: net::ERR_CONNECTION_REFUSED'));

    // Assert
    expect(zeroSize).toBe(false);
  });

  it('survives a thrown value that is not an Error', () => {
    // Act
    const zeroSize = isZeroSizeError('boom');

    // Assert
    expect(zeroSize).toBe(false);
  });
});

describe('isLoopbackUrl', () => {
  it.each([
    'http://127.0.0.1:41234/iframe.html',
    'http://localhost:6006/index.json',
    'http://[::1]:41234/assets/preview.mjs',
  ])('lets %s through to the corpus', (url) => {
    // Act
    const loopback = isLoopbackUrl(url);

    // Assert
    expect(loopback).toBe(true);
  });

  it.each([
    'https://fonts.googleapis.com/css2?family=Fraunces',
    'https://example.com/analytics.js',
    'http://127.0.0.1.evil.example/pixel.gif',
    'http://192.168.1.10/iframe.html',
    'not a url at all',
  ])('aborts %s', (url) => {
    // Act
    const loopback = isLoopbackUrl(url);

    // Assert
    expect(loopback).toBe(false);
  });
});

describe('fontCheckSpec', () => {
  it('builds a font shorthand for the first family of the stack', () => {
    // Act
    const spec = fontCheckSpec("'Atkinson Hyperlegible', sans-serif");

    // Assert
    expect(spec).toBe('1em "Atkinson Hyperlegible"');
  });

  it('accepts an unquoted family', () => {
    // Act
    const spec = fontCheckSpec('Fraunces, serif');

    // Assert
    expect(spec).toBe('1em "Fraunces"');
  });

  it('drops the fallbacks — a stack that reached its generic family is not loaded', () => {
    // Act
    const spec = fontCheckSpec("'JetBrains Mono', monospace");

    // Assert
    expect(spec).not.toContain('monospace');
  });

  it('returns null when the property resolved to nothing', () => {
    // Act
    // An empty custom property means the design system stylesheet never loaded, which
    // is a louder failure than a missing face and must not check as "font present".
    const spec = fontCheckSpec('  ');

    // Assert
    expect(spec).toBeNull();
  });
});

describe('fontsLoadCheckExpression', () => {
  it('forces the load before checking it, both against the same spec', () => {
    // Act
    const expression = fontsLoadCheckExpression('1em "Atkinson Hyperlegible"');

    // Assert
    expect(expression).toContain('document.fonts.load(');
    expect(expression).toContain('document.fonts.check(');
    expect(expression).toContain('"1em \\"Atkinson Hyperlegible\\""');
  });

  it('runs the check only after the load settles, not in parallel', () => {
    // Act
    // A load-then-check race would defeat the whole fix: `check` has to observe the
    // fetch this expression itself triggered, not a fetch some earlier call started.
    const expression = fontsLoadCheckExpression('1em "Fraunces"');

    // Assert
    expect(expression.indexOf('fonts.load')).toBeLessThan(
      expression.indexOf('fonts.check'),
    );
    expect(expression).toMatch(/fonts\.load\([^)]*\)\.then\(/);
  });
});

describe('stableWaitMs', () => {
  it('waits the policy minimum at the bottom of the draw', () => {
    // Act
    const wait = stableWaitMs(() => 0);

    // Assert
    expect(wait).toBe(DETERMINISM.stableShotIntervalMs.min);
  });

  it('waits the policy maximum at the top of the draw', () => {
    // Act
    const wait = stableWaitMs(() => 1);

    // Assert
    expect(wait).toBe(DETERMINISM.stableShotIntervalMs.max);
  });

  it('never leaves the policy range, whatever the draw', () => {
    // Arrange
    const { min, max } = DETERMINISM.stableShotIntervalMs;
    const draws = Array.from({ length: 200 }, (_, index) => index / 199);

    // Act
    const waits = draws.map((draw) => stableWaitMs(() => draw));

    // Assert
    expect(waits.every((wait) => wait >= min && wait <= max)).toBe(true);
  });

  it('jitters rather than pausing the same length twice', () => {
    // Act
    // A fixed pause can period-align with an animation and compare two shots taken at
    // the same point of its cycle, which reads as stable when nothing is.
    const waits = new Set(Array.from({ length: 20 }, () => stableWaitMs()));

    // Assert
    expect(waits.size).toBeGreaterThan(1);
  });
});

/** @param {string} expression @param {object} globals */
const inPage = (expression, globals) =>
  vm.runInContext(expression, vm.createContext(globals));

/** A `document` exposing only what the overlay probe reads. */
const fakeDocument = ({ bodyClasses = [], errorDisplay = null } = {}) => ({
  body: { classList: { contains: (name) => bodyClasses.includes(name) } },
  querySelector: () => errorDisplay,
});

describe('ERROR_OVERLAY_EXPRESSION', () => {
  it('reports the overlay Storybook reveals by putting a class on the body', () => {
    // Arrange
    const document = fakeDocument({ bodyClasses: ['sb-show-errordisplay'] });

    // Act
    const shown = inPage(ERROR_OVERLAY_EXPRESSION, { document });

    // Assert
    expect(shown).toBe(true);
  });

  it('reports a visible error display', () => {
    // Arrange
    const document = fakeDocument({ errorDisplay: { offsetParent: {} } });

    // Act
    const shown = inPage(ERROR_OVERLAY_EXPRESSION, { document });

    // Assert
    expect(shown).toBe(true);
  });

  it('ignores the hidden error display every Storybook page carries', () => {
    // Arrange
    // iframe.html always contains #error-display; presence alone would bucket the whole
    // corpus as errored.
    const document = fakeDocument({ errorDisplay: { offsetParent: null } });

    // Act
    const shown = inPage(ERROR_OVERLAY_EXPRESSION, { document });

    // Assert
    expect(shown).toBe(false);
  });

  it('reports no overlay on a page that rendered its story', () => {
    // Act
    const shown = inPage(ERROR_OVERLAY_EXPRESSION, { document: fakeDocument() });

    // Assert
    expect(shown).toBe(false);
  });
});

describe('STORY_PHASES_EXPRESSION', () => {
  it('reads the phase of every render the preview is tracking', () => {
    // Arrange
    const globals = {
      __STORYBOOK_PREVIEW__: {
        storyRenders: [{ phase: 'rendering' }, { phase: 'played' }],
      },
    };

    // Act
    const phases = inPage(STORY_PHASES_EXPRESSION, globals);

    // Assert
    expect(phases).toEqual(['rendering', 'played']);
  });

  it('reads no phase from a preview that never started', () => {
    // Act
    const phases = inPage(STORY_PHASES_EXPRESSION, {});

    // Assert
    expect(phases).toEqual([]);
  });
});

describe('captureAll', () => {
  it('opens its context in an explicit zone, so the pinned instant renders one day', async () => {
    // Arrange
    const browser = fakeBrowser();

    // Act
    await captureAll({ variants: [], baseUrl: BASE_URL, browser });

    // Assert
    expect(browser.contexts[0]?.options.timezoneId).toBe(PINNED_TIMEZONE);
  });

  it('keeps the context-level determinism options it already had beside it', async () => {
    // Arrange
    const browser = fakeBrowser();

    // Act
    await captureAll({ variants: [], baseUrl: BASE_URL, browser });

    // Assert
    expect(browser.contexts[0]?.options).toMatchObject({
      reducedMotion: 'reduce',
      deviceScaleFactor: DETERMINISM.deviceScaleFactor,
    });
  });

  it('pins the clock on the same context — half a pin is the bug this guards', async () => {
    // Arrange
    const browser = fakeBrowser();

    // Act
    await captureAll({ variants: [], baseUrl: BASE_URL, browser });

    // Assert
    expect(browser.contexts[0]?.initScripts[0]).toContain(PINNED_NOW_ISO);
  });
});

describe('afterShot', () => {
  const VARIANT = Object.freeze({
    key: 'organisms__desktop__dark__organisms-dialog--open',
    tier: 'organisms',
    viewport: 'desktop',
    theme: 'dark',
    id: STORY_ID,
  });
  const VIOLATIONS = Object.freeze([{ id: 'color-contrast', nodes: 2 }]);
  const SHOT = new Uint8Array([1, 2, 3]);
  const LEDGER_OUT = Object.freeze({ schema: 1, key: VARIANT.key, elements: [] });

  /** The two steps after a shot, as stand-ins: axe answers, the ledger as asked. */
  const steps = (collectLedger = async () => LEDGER_OUT) => ({
    runAxe: async () => [...VIOLATIONS],
    collectLedger,
  });

  it('runs no ledger unless one is asked for, and adds no field for it', async () => {
    // Act
    const after = await afterShot({}, VARIANT, {}, steps());

    // Assert
    expect(after).toEqual({ violations: VIOLATIONS });
  });

  it('records the ledger beside the violations when one is asked for', async () => {
    // Act
    const after = await afterShot({}, VARIANT, { ledger: true }, steps());

    // Assert
    expect(after).toEqual({
      violations: VIOLATIONS,
      ledger: LEDGER_OUT,
      ledgerWarning: null,
    });
  });

  it('keeps a failing ledger out of the bucket, the bytes and the violations', async () => {
    // Arrange
    const failing = steps(async () => {
      throw new Error('CDP went away');
    });

    // Act
    const without = shotResult(VARIANT, SHOT, await afterShot({}, VARIANT, {}, steps()));
    const broken = shotResult(
      VARIANT,
      SHOT,
      await afterShot({}, VARIANT, { ledger: true }, failing),
    );

    // Assert
    expect({
      same: [broken.bucket, broken.bytes, broken.violations],
      ledger: broken.ledger,
      warning: broken.ledgerWarning,
    }).toEqual({
      same: [without.bucket, without.bytes, without.violations],
      ledger: null,
      warning: 'token ledger not recorded: CDP went away',
    });
  });

  it('lets an axe failure stay the variant’s own error, as it was before any ledger', async () => {
    // Arrange
    const axeThrows = {
      runAxe: async () => Promise.reject(new Error('axe died')),
      collectLedger: async () => LEDGER_OUT,
    };

    // Act
    const after = afterShot({}, VARIANT, { ledger: true }, axeThrows);

    // Assert
    await expect(after).rejects.toThrow('axe died');
  });
});

describe(`the ledger of a story that declares ${ABSENT_TAG}`, () => {
  const absent = (tagged) =>
    Object.freeze({
      key: 'molecules__desktop__light__molecules-taglist--empty',
      tier: 'molecules',
      viewport: 'desktop',
      theme: 'light',
      id: 'molecules-taglist--empty',
      fullPage: false,
      absent: tagged ? ABSENT_TAG : null,
    });
  const SCALE = Object.freeze({ '--space-4': 16 });
  const ELEMENT = Object.freeze({
    path: 'ds-tag',
    anchor: null,
    rect: [0, 0, 40, 20],
    px: LEDGER.properties.map(() => 0),
    inline: LEDGER.properties.map(() => null),
  });

  /** A page whose walk measures what it is given, and whose CDP answers no node.
   *  `detach` stands in for the session's own, which a closing page can reject. */
  const fakePage = (elements, detach = async () => undefined) => ({
    evaluate: async () => ({ scale: SCALE, elements }),
    context: () => ({
      newCDPSession: async () => ({
        send: async (method) => {
          if (method === 'DOM.getDocument') return { root: { nodeId: 1 } };
          if (method === 'DOM.querySelectorAll') return { nodeIds: [] };
          return {};
        },
        detach,
      }),
    }),
  });
  const steps = { runAxe: async () => [], collectLedger };

  it('records an empty ledger and no warning when the walk finds nothing', async () => {
    // Act
    const after = await afterShot(fakePage([]), absent(true), { ledger: true }, steps);

    // Assert
    expect({
      elements: after.ledger?.elements,
      warning: after.ledgerWarning,
    }).toEqual({ elements: [], warning: null });
  });

  it('still warns on an empty walk when the story declares nothing', async () => {
    // Act
    const after = await afterShot(fakePage([]), absent(false), { ledger: true }, steps);

    // Assert
    expect({ ledger: after.ledger, warning: after.ledgerWarning }).toEqual({
      ledger: null,
      warning: 'token ledger not recorded: the walk found no element to measure',
    });
  });

  it('keeps the ledger but warns the tag is stale when the walk finds an element', async () => {
    // Act
    const after = await afterShot(
      fakePage([ELEMENT]),
      absent(true),
      { ledger: true },
      steps,
    );

    // Assert
    expect({
      elements: after.ledger?.elements.length,
      warning: after.ledgerWarning,
    }).toEqual({
      elements: 1,
      warning: `${ABSENT_TAG} is stale: the walk measured 1 element(s) on a story that declares it draws nothing`,
    });
  });

  it('keeps the ledger when detaching the CDP session fails', async () => {
    // Arrange
    const page = fakePage([ELEMENT], async () => {
      throw new Error('Target page, context or browser has been closed');
    });

    // Act
    const ledger = await collectLedger(page, absent(false));

    // Assert
    expect(ledger.elements).toHaveLength(1);
  });

  it(`names ${MOBILE_ABSENT_TAG} as the stale tag when that is what declared the variant absent`, async () => {
    // Arrange
    const variant = { ...absent(true), viewport: 'mobile', absent: MOBILE_ABSENT_TAG };

    // Act
    const after = await afterShot(fakePage([ELEMENT]), variant, { ledger: true }, steps);

    // Assert
    expect(after.ledgerWarning).toBe(
      `${MOBILE_ABSENT_TAG} is stale: the walk measured 1 element(s) on a story that declares it draws nothing`,
    );
  });
});

describe(`the ledger of a story that declares ${UNMEASURED_TAG}`, () => {
  const unmeasured = (tagged) =>
    Object.freeze({
      key: 'atoms__mobile__light__atoms-avatar--small',
      tier: 'atoms',
      viewport: 'mobile',
      theme: 'light',
      id: 'atoms-avatar--small',
      fullPage: false,
      absent: null,
      unmeasured: tagged ? UNMEASURED_TAG : null,
    });
  const ELEMENT = Object.freeze({
    path: 'ds-avatar',
    anchor: null,
    rect: [0, 0, 32, 32],
    px: LEDGER.properties.map(() => 0),
    inline: LEDGER.properties.map(() => null),
  });

  /** A page whose walk measures what it is given, and whose CDP answers no node. */
  const fakePage = (elements) => ({
    evaluate: async () => ({ scale: { '--space-4': 16 }, elements }),
    context: () => ({
      newCDPSession: async () => ({
        send: async (method) => {
          if (method === 'DOM.getDocument') return { root: { nodeId: 1 } };
          if (method === 'DOM.querySelectorAll') return { nodeIds: [] };
          return {};
        },
        detach: async () => undefined,
      }),
    }),
  });
  const steps = { runAxe: async () => [], collectLedger };

  it('records an empty ledger and no warning when the walk finds nothing', async () => {
    // Act
    const after = await afterShot(
      fakePage([]),
      unmeasured(true),
      { ledger: true },
      steps,
    );

    // Assert
    expect({
      elements: after.ledger?.elements,
      warning: after.ledgerWarning,
    }).toEqual({ elements: [], warning: null });
  });

  it('keeps the ledger but warns the tag is stale when the walk finds an element', async () => {
    // Act
    const after = await afterShot(
      fakePage([ELEMENT]),
      unmeasured(true),
      { ledger: true },
      steps,
    );

    // Assert
    expect({
      elements: after.ledger?.elements.length,
      warning: after.ledgerWarning,
    }).toEqual({
      elements: 1,
      warning: `${UNMEASURED_TAG} is stale: the walk measured 1 element(s) on a story that declares nothing it draws is spaced`,
    });
  });

  it('keeps the ledger and warns of nothing when an untagged story is measured', async () => {
    // Act
    const after = await afterShot(
      fakePage([ELEMENT]),
      unmeasured(false),
      { ledger: true },
      steps,
    );

    // Assert
    expect({
      elements: after.ledger?.elements.length,
      warning: after.ledgerWarning,
    }).toEqual({ elements: 1, warning: null });
  });

  it('still warns on an empty walk when the story is not tagged', async () => {
    // Act
    const after = await afterShot(
      fakePage([]),
      unmeasured(false),
      { ledger: true },
      steps,
    );

    // Assert
    expect({ ledger: after.ledger, warning: after.ledgerWarning }).toEqual({
      ledger: null,
      warning: 'token ledger not recorded: the walk found no element to measure',
    });
  });
});

describe('shotResult', () => {
  const VARIANT = Object.freeze({
    key: 'k',
    tier: 'atoms',
    viewport: 'desktop',
    theme: 'light',
    id: STORY_ID,
  });

  it('buckets a shot with violations as a11y', () => {
    // Act
    const result = shotResult(VARIANT, null, { violations: [{ id: 'x', nodes: 1 }] });

    // Assert
    expect(result.bucket).toBe('a11y');
  });

  it('buckets a clean shot as captured', () => {
    // Act
    const result = shotResult(VARIANT, null, { violations: [] });

    // Assert
    expect(result.bucket).toBe('captured');
  });
});

describe('traceNodes', () => {
  /** A CDP session that answers every node, recording what it was asked. */
  const fakeCdp = (nodeIds) => {
    const sent = [];
    return {
      sent,
      send: async (method, params) => {
        sent.push(method);
        if (method === 'DOM.getDocument') return { root: { nodeId: 1 } };
        if (method === 'DOM.querySelectorAll') return { nodeIds };
        if (method === 'CSS.getMatchedStylesForNode')
          return {
            matchedCSSRules: [
              {
                rule: {
                  origin: 'regular',
                  style: { cssProperties: [{ name: 'padding', value: '8px 16px' }] },
                },
              },
            ],
            inherited: [{ matchedCSSRules: [] }],
          };
        if (method === 'Accessibility.getPartialAXTree') {
          return {
            nodes: [{ role: { value: 'button' }, name: { value: `n${params.nodeId}` } }],
          };
        }
        return {};
      },
    };
  };

  /** A budget that never stops a two-node trace. */
  const ROOMY = Object.freeze({ floorMs: 1000, perNodeMs: 50, ceilingMs: 20_000 });

  /** A clock that advances `stepMs` each time it is read. */
  const ticking = (stepMs) => {
    let clock = 0;
    return () => (clock += stepMs);
  };

  it('traces every stamped node, in the order the page stamped them', async () => {
    // Arrange
    const cdp = fakeCdp([11, 12]);

    // Act
    const traced = await traceNodes(cdp, ROOMY);

    // Assert
    expect(traced.map((node) => node.ax.name)).toEqual(['n11', 'n12']);
  });

  // A node's payload carries every rule its ancestors matched, and holding a screen's
  // worth of them on four pages at once ran the console's capture out of heap.
  it('keeps the winning declarations of a node, never the payload they were read from', async () => {
    // Arrange
    const cdp = fakeCdp([11]);
    const padding = (text) => ({ text, origin: 'regular' });
    const unset = { text: null, origin: 'unknown' };

    // Act
    const traced = await traceNodes(cdp, ROOMY);

    // Assert
    expect(traced).toEqual([
      {
        declarations: {
          'padding-top': padding('8px'),
          'padding-right': padding('16px'),
          'padding-bottom': padding('8px'),
          'padding-left': padding('16px'),
          'row-gap': unset,
          'column-gap': unset,
        },
        ax: { role: 'button', name: 'n11' },
      },
    ]);
  });

  it('enables the DOM before CSS, which refuses to start without it', async () => {
    // Arrange
    const cdp = fakeCdp([]);

    // Act
    await traceNodes(cdp, ROOMY);

    // Assert
    expect(cdp.sent.indexOf('DOM.enable')).toBeLessThan(cdp.sent.indexOf('CSS.enable'));
  });

  it('stops at the budget and leaves the rest untraced', async () => {
    // Arrange
    const cdp = fakeCdp([11, 12, 13]);
    const budget = { floorMs: 1000, perNodeMs: 0, ceilingMs: 1000 };

    // Act
    const traced = await traceNodes(cdp, budget, ticking(600));

    // Assert
    expect(traced).toHaveLength(1);
  });

  // The 2026-10-30 set's report screen walked 223 elements, and a flat 1000 ms cut it
  // at the 74th: about 13.5 ms a node. A screen must be traced whole.
  it('traces the whole walk of a screen at the cost a screen measured', async () => {
    // Arrange
    const nodeIds = Array.from({ length: 250 }, (_, at) => at + 1);
    const cdp = fakeCdp(nodeIds);

    // Act
    const traced = await traceNodes(cdp, LEDGER.trace, ticking(14));

    // Assert
    expect(traced).toHaveLength(250);
  });

  // The 2026-12-07 set: census's workspace screen walked 857 elements, at up to 40 ms
  // a node under a four-worker capture, and a 20 s ceiling cut it near the 500th.
  it("traces the whole walk of census's largest screen at the cost it measured", async () => {
    // Arrange
    const nodeIds = Array.from({ length: 857 }, (_, at) => at + 1);
    const cdp = fakeCdp(nodeIds);

    // Act
    const traced = await traceNodes(cdp, LEDGER.trace, ticking(40));

    // Assert
    expect(traced).toHaveLength(857);
  });

  // The 2026-12-23 set, captured two minutes after the machine started: the same screens
  // that cost 11-21 ms a node on a quiet host cost up to 91, and 50 ms a node cut them.
  // The 20-element story is the floor's case: a cold host cut one at its 9th element.
  it.each([
    { walk: 'a small story', nodes: 20, costMs: 111 },
    { walk: "the console's expanded shot", nodes: 128, costMs: 91 },
    { walk: "census's largest screen", nodes: 926, costMs: 91 },
  ])('traces the whole walk of $walk on a loaded host', async ({ nodes, costMs }) => {
    // Arrange
    const cdp = fakeCdp(Array.from({ length: nodes }, (_, at) => at + 1));

    // Act
    const traced = await traceNodes(cdp, LEDGER.trace, ticking(costMs));

    // Assert
    expect(traced).toHaveLength(nodes);
  });

  it('still stops a runaway trace at the ceiling', async () => {
    // Arrange
    const nodeIds = Array.from({ length: 250 }, (_, at) => at + 1);
    const cdp = fakeCdp(nodeIds);

    // Act
    const traced = await traceNodes(cdp, LEDGER.trace, ticking(5000));

    // Assert
    expect(traced.length).toBeLessThan(250);
  });
});

describe('traceBudgetMs', () => {
  it('allows each node its share, never less than the floor nor more than the ceiling', () => {
    // Arrange
    const budget = { floorMs: 1000, perNodeMs: 50, ceilingMs: 20_000 };

    // Act
    const allowed = [1, 223, 10_000].map((nodes) => traceBudgetMs(nodes, budget));

    // Assert
    expect(allowed).toEqual([1000, 11_150, 20_000]);
  });
});

describe('captureAll and the ledger', () => {
  it('opens the same context whether or not a ledger is asked for', async () => {
    // Arrange
    const plain = fakeBrowser();
    const withLedger = fakeBrowser();

    // Act
    await captureAll({ variants: [], baseUrl: BASE_URL, browser: plain });
    await captureAll({
      variants: [],
      baseUrl: BASE_URL,
      browser: withLedger,
      ledger: true,
    });

    // Assert
    expect(withLedger.contexts[0]?.options).toEqual(plain.contexts[0]?.options);
  });
});
