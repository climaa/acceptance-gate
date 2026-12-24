import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ERROR_OVERLAY_EXPRESSION,
  STORY_PHASES_EXPRESSION,
  buildStoryUrl,
  captureAll,
  fontCheckSpec,
  fontsLoadCheckExpression,
} from '../capture.mjs';
import { FREEZE_CSS, RENDER_PHASE_EXPRESSION } from '../determinism.mjs';
import { CAPTURE_TARGET, DETERMINISM, VIEWPORTS } from '../policy.mjs';

// `captureAll` from one variant to its row, on a browser that is not one. Axe is the
// only module stood in for: it drives the page through Playwright's own internals,
// which no fake page has.
const axe = vi.hoisted(() => ({
  /** @type {{ id: string, nodes: unknown[] }[]} */
  violations: [],
  /** @type {string[][]} */
  tags: [],
}));

vi.mock('@axe-core/playwright', () => ({
  AxeBuilder: class {
    constructor({ page }) {
      this.page = page;
    }

    withTags(tags) {
      axe.tags.push(tags);
      return this;
    }

    async analyze() {
      this.page.log.push('axe');
      return { violations: axe.violations };
    }
  },
}));

afterEach(() => {
  axe.violations = [];
  axe.tags = [];
});

const BASE_URL = 'http://127.0.0.1:41234';
const FONT_STACK = '"Body Face", sans-serif';
const FONT_SPEC = fontCheckSpec(FONT_STACK);

/** A PNG header, which is all a shot's size is read from. `mark` tells two shots of the
 *  same size apart. */
const png = (mark, { width = 40, height = 20 } = {}) => {
  const bytes = new Uint8Array(25);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  bytes.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  bytes[24] = mark;
  return bytes;
};

const [A, B, C, D, E] = [1, 2, 3, 4, 5].map((mark) => png(mark));
/** What the page as a whole looks like, as opposed to the capture target. */
const PAGE_SHOT = png(99, { width: 1280, height: 800 });

const variant = (overrides = {}) => ({
  key: 'atoms__desktop__light__atoms-button--primary',
  tier: 'atoms',
  viewport: 'desktop',
  theme: 'light',
  id: 'atoms-button--primary',
  ...overrides,
});

/** A story that renders, holds still and has its face. Each test names what differs. */
const HEALTHY = {
  phases: ['completed'],
  /** Whether the wait for the render phase runs out. */
  waitTimesOut: false,
  overlay: false,
  fontStack: FONT_STACK,
  fontLoaded: true,
  /** The target's shots in order; the last one repeats. An `Error` is thrown. */
  shots: [A],
  /** Whether the page can still be photographed once something has failed. */
  pageDied: false,
};

/** A page showing whichever story its URL names, logging what it is asked in order. */
const fakePage = (stories, log) => {
  let story = HEALTHY;
  let taken = 0;

  const answers = () =>
    new Map([
      [STORY_PHASES_EXPRESSION, story.phases],
      [ERROR_OVERLAY_EXPRESSION, story.overlay],
      ['document.fonts.ready.then(() => true)', true],
      ['getComputedStyle(document.body).fontFamily', story.fontStack],
      [fontsLoadCheckExpression(FONT_SPEC), story.fontLoaded],
    ]);

  return {
    log,
    setViewportSize: async (size) => {
      log.push(`viewport ${size.width}`);
    },
    goto: async (url) => {
      log.push(`goto ${url}`);
      story = { ...HEALTHY, ...stories[new URL(url).searchParams.get('id')] };
      taken = 0;
    },
    addStyleTag: async ({ content }) => {
      log.push(content === FREEZE_CSS ? 'freeze' : 'style');
    },
    waitForFunction: async (expression) => {
      if (expression !== RENDER_PHASE_EXPRESSION) throw new Error('unexpected wait');
      if (story.waitTimesOut) throw new Error('Timeout 30000ms exceeded.');
    },
    waitForTimeout: async () => {
      log.push('pause');
    },
    evaluate: async (expression) => {
      const known = answers();
      if (!known.has(expression)) throw new Error('unexpected evaluate');
      return known.get(expression);
    },
    locator: (selector) => ({
      screenshot: async () => {
        log.push(`shoot ${selector}`);
        const shot = story.shots[Math.min(taken, story.shots.length - 1)];
        taken += 1;
        if (shot instanceof Error) throw shot;
        return shot;
      },
    }),
    screenshot: async ({ fullPage = false }) => {
      log.push(fullPage ? 'shoot full page' : 'shoot page');
      if (story.pageDied) throw new Error('Target page has been closed');
      return PAGE_SHOT;
    },
  };
};

/** The browser `captureAll` is handed. `stories` maps a story id to what it does
 *  differently from {@link HEALTHY}. */
const fakeBrowser = (stories = {}, { newPageFails = false } = {}) => {
  const browser = {
    /** @type {string[]} */
    log: [],
    closed: 0,
    /** @type {((route: unknown) => unknown) | undefined} */
    onRequest: undefined,
    newContext: async () => ({
      addInitScript: async () => {},
      route: async (_pattern, handler) => {
        browser.onRequest = handler;
      },
      newPage: async () => {
        if (newPageFails) throw new Error('no page to be had');
        return fakePage(stories, browser.log);
      },
      close: async () => {
        browser.closed += 1;
      },
    }),
  };

  return browser;
};

/** One variant's row, its story behaving as `behaviour` says. */
const captureOne = async (behaviour, overrides = {}) => {
  const planned = variant(overrides);
  const browser = fakeBrowser({ [planned.id]: behaviour });
  const [result] = await captureAll({
    variants: [planned],
    baseUrl: BASE_URL,
    browser,
  });

  return { result, log: browser.log };
};

describe('capturing one variant', () => {
  it('returns the stable shot of a healthy story, sized from its own bytes', async () => {
    // Act
    const { result } = await captureOne({ shots: [A] });

    // Assert
    expect(result).toEqual({
      ...variant(),
      bucket: 'captured',
      bytes: A,
      width: 40,
      height: 20,
      violations: [],
      error: null,
    });
  });

  // Each step is only right where it stands: a resize after `goto` never reaches the
  // preview, a freeze after the shot freezes nothing, and axe touches the page.
  it('sizes, opens, freezes, shoots twice with a pause between, then runs axe', async () => {
    // Act
    const { log } = await captureOne({});

    // Assert
    expect(log).toEqual([
      `viewport ${VIEWPORTS.desktop.width}`,
      `goto ${buildStoryUrl(BASE_URL, variant())}`,
      'freeze',
      `shoot ${CAPTURE_TARGET}`,
      'pause',
      `shoot ${CAPTURE_TARGET}`,
      'axe',
    ]);
  });

  it('shoots the whole page for a full-page variant, never the target', async () => {
    // Act
    const { result, log } = await captureOne({}, { fullPage: true });

    // Assert
    expect({
      bytes: result.bytes,
      shots: log.filter((at) => at.startsWith('shoot')),
    }).toEqual({ bytes: PAGE_SHOT, shots: ['shoot full page', 'shoot full page'] });
  });

  it('buckets axe violations as a11y, each with the number of nodes it hit', async () => {
    // Arrange
    axe.violations = [{ id: 'color-contrast', nodes: [{}, {}] }];

    // Act
    const { result } = await captureOne({});

    // Assert
    expect({ bucket: result.bucket, violations: result.violations }).toEqual({
      bucket: 'a11y',
      violations: [{ id: 'color-contrast', nodes: 2 }],
    });
  });

  it('asks axe for WCAG A and AA alone', async () => {
    // Act
    await captureOne({});

    // Assert
    expect(axe.tags).toEqual([['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']]);
  });

  it('trusts the phases over a wait that ran out as the story finished', async () => {
    // Act
    const { result } = await captureOne({ waitTimesOut: true });

    // Assert
    expect(result.bucket).toBe('captured');
  });

  it.each([true, false])('records a ledger only when asked: %s', async (ledger) => {
    // Arrange
    const browser = fakeBrowser();

    // Act
    const [result] = await captureAll({
      variants: [variant()],
      baseUrl: BASE_URL,
      browser,
      ledger,
    });

    // Assert
    expect('ledger' in result).toBe(ledger);
  });
});

describe('the stable-shot loop', () => {
  it('reshoots a moving story until two consecutive shots match', async () => {
    // Act
    const { result } = await captureOne({ shots: [A, B, B] });

    // Assert
    expect({ bucket: result.bucket, bytes: result.bytes }).toEqual({
      bucket: 'captured',
      bytes: B,
    });
  });

  it('compares each shot with the one before it, never with the first', async () => {
    // Act
    const { result } = await captureOne({ shots: [A, B, A, C, C] });

    // Assert
    expect(result.bytes).toEqual(C);
  });

  it('gives up on a story still moving once the retries are spent', async () => {
    // Arrange
    const shots = [A, B, C, D, E, E];

    // Act
    const { result } = await captureOne({ shots });

    // Assert
    expect({ bucket: result.bucket, error: result.error }).toEqual({
      bucket: 'errored',
      error: `still moving after ${DETERMINISM.retries} retries — nothing here can be baselined`,
    });
  });
});

describe('a story that cannot be captured', () => {
  it.each([
    {
      fault: 'a render that never settles',
      behaviour: { waitTimesOut: true, phases: ['completed', 'rendering'] },
      error: 'story never finished rendering (completed, rendering)',
    },
    {
      fault: 'a preview that never started',
      behaviour: { waitTimesOut: true, phases: [] },
      error: 'story never finished rendering (the preview never started)',
    },
    {
      fault: "Storybook's error overlay",
      behaviour: { overlay: true },
      error: 'Storybook showed its error overlay instead of the story',
    },
    {
      fault: 'a page with no body face',
      behaviour: { fontStack: '' },
      error: 'the page resolved no body font family',
    },
    {
      fault: 'a face that did not load',
      behaviour: { fontLoaded: false },
      error: `${FONT_SPEC} had not loaded when the shot was taken`,
    },
    {
      fault: 'a target of zero size',
      behaviour: { shots: [new Error('Node has 0 size')] },
      error: `${CAPTURE_TARGET} has zero size — the story rendered nothing`,
    },
    {
      fault: 'a browser that broke mid-shot',
      behaviour: { shots: [new Error('Protocol error: session closed')] },
      error: 'Protocol error: session closed',
    },
  ])('names $fault and keeps a shot of the page', async ({ behaviour, error }) => {
    // Act
    const { result } = await captureOne(behaviour);

    // Assert
    expect(result).toMatchObject({ bucket: 'errored', error, bytes: PAGE_SHOT });
  });

  it('keeps the first failure when the page is too dead to photograph', async () => {
    // Act
    const { result } = await captureOne({ overlay: true, pageDied: true });

    // Assert
    expect(result).toMatchObject({
      bucket: 'errored',
      error: 'Storybook showed its error overlay instead of the story',
      bytes: null,
      width: null,
      height: null,
    });
  });

  it('costs the run nothing but its own row', async () => {
    // Arrange
    const ids = ['a--one', 'a--broken', 'a--two', 'a--three', 'a--four', 'a--five'];
    const browser = fakeBrowser({ 'a--broken': { overlay: true } });

    // Act
    const results = await captureAll({
      variants: ids.map((id) => variant({ id, key: id })),
      baseUrl: BASE_URL,
      browser,
    });

    // Assert
    expect(results.map(({ id, bucket }) => [id, bucket])).toEqual(
      ids.map((id) => [id, id === 'a--broken' ? 'errored' : 'captured']),
    );
  });
});

describe("the run's context", () => {
  it.each([
    { url: `${BASE_URL}/iframe.html`, answer: 'continue' },
    { url: 'https://fonts.example.com/face.woff2', answer: 'abort' },
  ])('answers a request for $url with $answer', async ({ url, answer }) => {
    // Arrange
    const browser = fakeBrowser();
    const route = {
      request: () => ({ url: () => url }),
      continue: () => 'continue',
      abort: () => 'abort',
    };
    await captureAll({ variants: [], baseUrl: BASE_URL, browser });

    // Act
    const answered = browser.onRequest?.(route);

    // Assert
    expect(answered).toBe(answer);
  });

  it('is closed even when no page can be opened', async () => {
    // Arrange
    const browser = fakeBrowser({}, { newPageFails: true });

    // Act
    const run = captureAll({ variants: [variant()], baseUrl: BASE_URL, browser });

    // Assert
    await expect(run).rejects.toThrow('no page to be had');
    expect(browser.closed).toBe(1);
  });
});
