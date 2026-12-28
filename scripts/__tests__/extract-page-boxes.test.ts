import { afterEach, describe, expect, it, vi } from 'vitest';

// @ts-expect-error — plain .mjs that runs in the browser, no declaration file.
import { extractPage } from '../pen/tiles-from-dom/extract-page.mjs';

/**
 * What `extractPage` draws for the boxes, form controls, pseudo-elements and images
 * of a page; tiles-from-dom.test.ts holds its SVG shapes and its text. The DOM is
 * faked: each element carries its computed style and its box, in viewport coordinates.
 * The root's box starts at (10, 20), so a viewport point (x, y) lands at (x - 10, y - 20).
 */
type Css = Record<string, string>;
type Rect = [left: number, top: number, width: number, height: number];
type Fake = Record<string, unknown> & { css: Css; childNodes: unknown[] };

const INK = 'rgb(10, 20, 30)';
const PAPER = 'rgb(200, 210, 220)';
const INK_RGBA = [10, 20, 30, 1];
const PAPER_RGBA = [200, 210, 220, 1];
const ROOT: Rect = [10, 20, 100, 50];

const side = (name: string, width: string, colour: string): Css => ({
  [`border${name}Style`]: 'solid',
  [`border${name}Width`]: width,
  [`border${name}Color`]: colour,
});
const border = (width: string, colour = INK): Css =>
  Object.assign(
    {},
    ...['Top', 'Right', 'Bottom', 'Left'].map((s) => side(s, width, colour)),
  );
const BASE: Css = {
  display: 'block',
  visibility: 'visible',
  opacity: '1',
  overflowX: 'visible',
  overflowY: 'visible',
  clipPath: 'none',
  backgroundColor: 'transparent',
  backgroundImage: 'none',
  borderTopLeftRadius: '0px',
  ...border('0px'),
  paddingLeft: '0px',
  paddingRight: '0px',
  boxShadow: 'none',
  outlineStyle: 'none',
  outlineWidth: '0px',
  color: INK,
  textTransform: 'none',
  fontFamily: '"Inter", sans-serif',
  fontSize: '10px',
  fontWeight: '600',
  fontStyle: 'normal',
  letterSpacing: 'normal',
  fontVariantNumeric: 'normal',
  textDecorationLine: 'none',
  textOverflow: 'clip',
  textAlign: 'start',
};

function element(
  css: Css = {},
  rect: Rect = ROOT,
  children: Fake[] = [],
  extra: Record<string, unknown> = {},
): Fake {
  const [left, top, width, height] = rect;
  const attributes: Record<string, string> = {};
  const self: Fake = {
    nodeType: 1,
    tagName: 'DIV',
    css: { ...BASE, ...css },
    parentElement: null,
    childNodes: children,
    attributes,
    setAttribute: (name: string, value: string) => {
      attributes[name] = value;
    },
    prepend: (node: unknown) => self.childNodes.unshift(node),
    append: (node: unknown) => self.childNodes.push(node),
    querySelectorAll: () => children,
    getBoundingClientRect: () => ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
    }),
    ...extra,
  };
  for (const child of children) child.parentElement = self;
  return self;
}

/** A computed style: its properties by name, as a list, and through getPropertyValue. */
const computed = (css: Css) => ({
  ...css,
  getPropertyValue: (name: string) => css[name] ?? '',
  *[Symbol.iterator]() {
    yield* Object.keys(css);
  },
});

/** The <span> a pseudo-element is swapped for: it wears what the swap sets on it. */
function span() {
  const self: Fake = element({}, [10, 20, 5, 10]);
  self.style = {
    setProperty: (name: string, value: string) => {
      self.css[name] = value;
    },
  };
  Object.defineProperty(self, 'textContent', {
    set: (data: string) => self.childNodes.push({ nodeType: 3, data }),
  });
  return self;
}

function extract(root: Fake, { fullPage = false } = {}) {
  const context = {
    font: '',
    measureText: (str: string) => ({
      width: str.length * 5,
      fontBoundingBoxAscent: 8,
      fontBoundingBoxDescent: 2,
    }),
  };
  const heads: { textContent?: string }[] = [];
  let at = 0;
  vi.stubGlobal('SVGElement', class {});
  vi.stubGlobal('window', { scrollX: 3, scrollY: 100 });
  vi.stubGlobal('getComputedStyle', (el: Fake, pseudo?: string) =>
    computed(pseudo ? ((el[pseudo] as Css | undefined) ?? { content: 'none' }) : el.css),
  );
  vi.stubGlobal('document', {
    documentElement: { scrollWidth: 1280, scrollHeight: 2400 },
    head: { append: (node: object) => heads.push(node) },
    querySelector: () => root,
    createElement: (tag: string) =>
      tag === 'span' ? span() : { getContext: () => context },
    createRange: () => ({
      setStart: (_: unknown, i: number) => {
        at = i;
      },
      setEnd: () => {},
      getClientRects: () => [
        { left: 10 + at * 5, right: 15 + at * 5, top: 20, width: 5, height: 10 },
      ],
    }),
  });
  return { ...extractPage({ fullPage, target: 'div' }), heads };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('extractPage on a box', () => {
  it('draws the background with its radius, no larger than half the box', () => {
    // Arrange
    const pill = element(
      { backgroundColor: PAPER, borderTopLeftRadius: '999px', opacity: '0.5' },
      [20, 30, 40, 16],
    );

    // Act
    const { ops } = extract(element({}, ROOT, [pill]));

    // Assert
    expect(ops).toEqual([
      { t: 'r', x: 10, y: 10, w: 40, h: 16, rad: 8, c: [200, 210, 220, 0.5] },
    ]);
  });

  it('draws a uniform border on a rounded box as one stroke, centred on its edge', () => {
    // Arrange
    const card = element({ ...border('2px'), borderTopLeftRadius: '6px' }, ROOT);

    // Act
    const { ops } = extract(card);

    // Assert
    expect(ops).toEqual([
      { t: 's', x: 1, y: 1, w: 98, h: 48, rad: 5, sw: 2, c: INK_RGBA },
    ]);
  });

  it('draws the sides of any other border as rectangles that do not overlap', () => {
    // Arrange
    const card = element({ ...border('1px'), ...side('Top', '4px', PAPER) }, ROOT);

    // Act
    const { ops } = extract(card);

    // Assert: top, bottom, left, right
    expect(ops).toEqual([
      { t: 'r', x: 0, y: 0, w: 100, h: 4, rad: 0, c: PAPER_RGBA },
      { t: 'r', x: 0, y: 49, w: 100, h: 1, rad: 0, c: INK_RGBA },
      { t: 'r', x: 0, y: 4, w: 1, h: 45, rad: 0, c: INK_RGBA },
      { t: 'r', x: 99, y: 4, w: 1, h: 45, rad: 0, c: INK_RGBA },
    ]);
  });

  it('skips a side styled none, whatever width it still carries', () => {
    // Arrange
    const card = element({ ...border('1px'), borderTopStyle: 'none' }, ROOT);

    // Act
    const { ops } = extract(card);

    // Assert
    expect(ops.map((op: { x: number; y: number }) => [op.x, op.y])).toEqual([
      [0, 49],
      [0, 0],
      [99, 0],
    ]);
  });

  it('cuts a box to every ancestor that clips', () => {
    // Arrange: the outer clip ends at x 50, the inner one at y 30.
    const fill = { backgroundColor: PAPER };
    const inner = element(
      { overflowY: 'hidden' },
      [10, 20, 100, 30],
      [element(fill, [30, 40, 60, 20]), element(fill, [80, 25, 10, 10])],
    );
    const outer = element({ overflowX: 'clip' }, [10, 20, 50, 50], [inner]);

    // Act
    const { ops } = extract(element({}, ROOT, [outer]));

    // Assert: the second box lies past the outer clip, so nothing of it is drawn.
    expect(ops).toEqual([{ t: 'r', x: 20, y: 20, w: 30, h: 10, rad: 0, c: PAPER_RGBA }]);
  });

  it('reports a gradient it cannot draw, and draws nothing for a box with no area', () => {
    // Arrange
    const backgroundImage = 'linear-gradient(rgb(0, 0, 0), rgb(1, 1, 1))';
    const root = element({}, ROOT, [
      element({ backgroundImage }, [10, 20, 8, 6]),
      element({ backgroundImage }, [10, 20, 0, 6]),
      element({ backgroundImage }, [10, 20, 8, 0]),
    ]);

    // Act
    const { ops } = extract(root);

    // Assert
    expect(ops).toEqual([
      { t: 'g', x: 0, y: 0, w: 8, h: 6, img: backgroundImage, c: [0, 0, 0, 0] },
    ]);
  });
});

describe('extractPage on a hatch', () => {
  const hatch = (stops: string, rect: Rect, css: Css = {}) =>
    element(
      { backgroundImage: `repeating-linear-gradient(45deg, ${stops})`, ...css },
      rect,
    );
  const half = `${INK} 0%, ${INK} 50%, ${PAPER} 50%, ${PAPER} 100%`;

  it('lays the second colour down and each band of the first over it, from the bottom left, faded as one', () => {
    // Arrange: one period spans the diagonal, so its band is the lower-left half.
    const root = element({}, ROOT, [hatch(half, [10, 20, 10, 10], { opacity: '0.5' })]);

    // Act
    const [faded] = extract(root).ops;

    // Assert
    expect(faded).toMatchObject({ t: 'o', o: 0.5 });
    const { ops } = faded;
    expect(ops[0]).toEqual({
      t: 'r',
      x: 0,
      y: 0,
      w: 10,
      h: 10,
      rad: 0,
      c: [200, 210, 220, 1],
    });
    expect(ops[1]).toMatchObject({ t: 'p', c: [10, 20, 30, 1] });
    const first = ops[1].d.split('Z')[0].slice(1).split('L');
    expect(new Set(first)).toEqual(new Set(['0.00 0.00', '0.00 10.00', '10.00 10.00']));
    expect(ops).toHaveLength(2);
  });

  it('repeats a band given in pixels every period, cut to the box', () => {
    // Arrange: 30 + 10 over √2 is a 28.3px run, so bands start at 0, 10 and 20.
    const px = `${INK} 0px, ${INK} 4px, ${PAPER} 4px, ${PAPER} 10px`;
    const root = element({}, ROOT, [hatch(px, [10, 20, 30, 10])]);

    // Act
    const { ops } = extract(root);

    // Assert
    const points = [...ops[1].d.matchAll(/([\d.-]+) ([\d.-]+)/g)];
    expect(ops[1].d.match(/Z/g)).toHaveLength(3);
    expect(points.every(([, x]) => Number(x) >= 0 && Number(x) <= 30)).toBe(true);
    expect(points.every(([, , y]) => Number(y) >= 0 && Number(y) <= 10)).toBe(true);
  });

  it('draws no hatch from fewer than four stops, nor one clipped away', () => {
    // Arrange
    const away = element(
      { overflowX: 'hidden' },
      [10, 20, 20, 20],
      [hatch(half, [60, 20, 10, 10])],
    );
    const root = element({}, ROOT, [hatch(`${INK} 0%, ${PAPER} 50%`, ROOT), away]);

    // Act
    const { ops } = extract(root);

    // Assert
    expect(ops).toEqual([]);
  });
});

describe('extractPage on a form control', () => {
  const only = (control: Fake) => extract(element({}, ROOT, [control])).ops;

  it("draws a select's chosen option and its chevron", () => {
    // Arrange
    const select = element({ paddingLeft: '8px' }, [10, 20, 80, 30], [], {
      tagName: 'SELECT',
      options: [{ text: 'All' }, { text: 'Changed' }],
      selectedIndex: 1,
    });

    // Act
    const ops = only(select);

    // Assert: the baseline centres a 10px line in 30px; the chevron centres on (67, 15).
    expect(ops).toEqual([
      expect.objectContaining({ t: 't', s: 'Changed', x: 8, y: 18, c: INK_RGBA }),
      {
        t: 'ps',
        d: 'M63.00 13.00L67.00 17.00L71.00 13.00',
        sw: 1.8,
        cap: 'round',
        join: 'round',
        c: INK_RGBA,
      },
    ]);
  });

  it('draws the text of a select with nothing chosen as empty', () => {
    // Arrange
    const select = element({}, [10, 20, 80, 30], [], {
      tagName: 'SELECT',
      options: [],
      selectedIndex: -1,
    });

    // Act
    const ops = only(select);

    // Assert
    expect(ops[0].s).toBe('');
  });

  it('draws a radio as a ring in the strong border token, dotted in the accent when checked', () => {
    // Arrange
    const radio = element(
      { '--color-border-strong': '#0a0b0c', '--color-accent': ' #ff8000 ' },
      [10, 20, 13, 13],
      [],
      { tagName: 'INPUT', type: 'radio', checked: true },
    );

    // Act
    const ops = only(radio);

    // Assert
    expect(ops).toEqual([
      { t: 'es', x: 6.5, y: 6.5, rx: 6, ry: 6, sw: 1, c: [10, 11, 12, 1] },
      { t: 'e', x: 6.5, y: 6.5, rx: 3, ry: 3, c: [255, 128, 0, 1] },
    ]);
  });

  it('falls back from the strong border to the plain one, then to the text colour', () => {
    // Arrange
    const box = (css: Css) =>
      element(css, [10, 20, 13, 13], [], { tagName: 'INPUT', type: 'checkbox' });

    // Act
    const rings = [
      box({ '--color-border': '#010203' }),
      box({ '--color-border-strong': 'nonsense' }),
      box({}),
    ].map((control) => only(control));

    // Assert
    expect(rings.map((ops) => ops.map((op: { c: number[] }) => op.c))).toEqual([
      [[1, 2, 3, 1]],
      [INK_RGBA],
      [INK_RGBA],
    ]);
  });

  it('draws nothing of its own for a textarea or a hidden control', () => {
    // Arrange
    const rect: Rect = [10, 20, 80, 30];
    const root = element({}, ROOT, [
      element({}, rect, [], { tagName: 'TEXTAREA', type: 'textarea' }),
      element({ visibility: 'hidden' }, rect, [], { tagName: 'INPUT', type: 'radio' }),
    ]);

    // Act
    const { ops } = extract(root);

    // Assert
    expect(ops).toEqual([]);
  });
});

describe('extractPage on pseudo-elements', () => {
  const words = (ops: { s?: string }[]) => ops.map((op) => op.s);

  it('swaps ::before and ::after for spans around the content, unescaping their text', () => {
    // Arrange
    const quote = element({}, ROOT, [element({ display: 'none' })], {
      '::before': { content: '"\\2014 a"', color: PAPER },
      '::after': { content: '"z"' },
    });

    // Act
    const { ops, heads } = extract(element({}, ROOT, [quote]));

    // Assert
    expect(words(ops)).toEqual(['—a', 'z']);
    expect(ops[0].c).toEqual(PAPER_RGBA);
    expect(quote.attributes).toEqual({ 'data-pz-before': '', 'data-pz-after': '' });
    expect(heads[0]?.textContent).toContain('content:none!important');
  });

  it('keeps the box of one whose content is not a literal, with no text', () => {
    // Arrange
    const dot = element({}, ROOT, [], {
      '::before': { content: 'url("a.png")', backgroundColor: PAPER },
    });

    // Act
    const { ops } = extract(element({}, ROOT, [dot]));

    // Assert
    expect(ops).toEqual([{ t: 'r', x: 0, y: 0, w: 5, h: 10, rad: 0, c: PAPER_RGBA }]);
  });

  it.each([
    ['no content', { content: '' }],
    ['content none', { content: 'none' }],
    ['content normal', { content: 'normal' }],
    ['display none', { content: '"x"', display: 'none' }],
  ])('leaves one with %s alone', (_, style) => {
    // Arrange
    const plain = element({}, ROOT, [], { '::before': style });

    // Act
    const { ops } = extract(element({}, ROOT, [plain]));

    // Assert
    expect(ops).toEqual([]);
    expect(plain.attributes).toEqual({});
  });
});

describe('extractPage on the page as a whole', () => {
  it('reports an image with the source it loaded', () => {
    // Arrange
    const img = element({}, [15, 30, 40, 20], [], {
      tagName: 'IMG',
      currentSrc: 'https://example.test/a.png',
    });

    // Act
    const { ops, size } = extract(element({}, ROOT, [img]));

    // Assert
    expect(ops).toEqual([
      {
        t: 'img',
        x: 5,
        y: 10,
        w: 40,
        h: 20,
        src: 'https://example.test/a.png',
        c: [0, 0, 0, 0],
      },
    ]);
    expect(size).toEqual([100, 50]);
  });

  it('measures a full page from the document, scroll included, not from the target', () => {
    // Arrange
    const root = element({ backgroundColor: PAPER }, ROOT);

    // Act
    const { ops, size } = extract(root, { fullPage: true });

    // Assert
    expect(ops).toEqual([
      { t: 'r', x: 13, y: 120, w: 100, h: 50, rad: 0, c: PAPER_RGBA },
    ]);
    expect(size).toEqual([1280, 2400]);
  });
});
