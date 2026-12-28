import { afterEach, describe, expect, it, vi } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as svg from '../pen/tiles-from-dom/svg.mjs';
// @ts-expect-error — plain .mjs that runs in the browser, no declaration file.
import { extractPage } from '../pen/tiles-from-dom/extract-page.mjs';

const {
  createTables,
  element,
  lightPreview,
  pairThemes,
  readSentinel,
  renderTile,
  sentinel,
} = svg;

/**
 * A tile drawn from a rendered story reaches Pen as an SVG whose colours are
 * sentinels: Pen's SVG import knows nothing of design tokens, so the colour
 * carries a palette slot the place snippet names by the token whose light and
 * dark values both match. These pin the pairing and the encoding that make the
 * dark tile, a ref of the light one, come out right.
 */
type Rgba = [number, number, number, number];
const INK: Rgba = [15, 27, 24, 1];
const PAPER: Rgba = [238, 243, 241, 1];
const NIGHT: Rgba = [13, 21, 19, 1];
const rect = (c: Rgba, x = 0) => ({ t: 'r', x, y: 0, w: 10, h: 10, rad: 0, c });
const label = (c: Rgba, s = 'Models') => ({
  t: 't',
  x: 4,
  y: 12,
  s,
  ff: 'Inter',
  fs: 13,
  fw: '400',
  ls: 0.6,
  c,
});

describe('pairThemes', () => {
  it('pairs each light operation with the dark one drawn in the same place', () => {
    // Arrange
    const light = [rect(PAPER), label(INK)];
    const dark = [rect(NIGHT), label(PAPER)];

    // Act
    const pairs = pairThemes(light, dark);

    // Assert
    expect(pairs.map((p: { flag: number; dark: Rgba }) => [p.flag, p.dark])).toEqual([
      [0, NIGHT],
      [0, PAPER],
    ]);
  });

  it('keeps an operation one theme draws and the other does not, flagged for its theme', () => {
    // Arrange — the theme toggle draws a moon in light and a sun in dark
    const moon = { t: 'ps', d: 'M1 1L2 2', sw: 1.5, c: INK };
    const sun = { t: 'es', x: 5, y: 5, rx: 3, ry: 3, sw: 1.5, c: PAPER };

    // Act
    const pairs = pairThemes([rect(PAPER), moon], [rect(NIGHT), sun]);

    // Assert
    expect(
      pairs.map((p: { flag: number; op: { t: string } }) => [p.op.t, p.flag]),
    ).toEqual([
      ['r', 0],
      ['ps', 1],
      ['es', 2],
    ]);
  });
});

describe('sentinels', () => {
  it('reads back the flag, style, slot and alpha it wrote, in the short form Pen may use', () => {
    // Arrange
    const written = sentinel(0, 0, 0x10);

    // Act
    const long = readSentinel(`${written}80`);
    const short = readSentinel('#001');

    // Assert
    expect(written).toBe('#000011');
    expect(long).toEqual({ flag: 0, style: 0, slot: 0x10, alpha: 128 / 255 });
    expect(short).toEqual({ flag: 0, style: 0, slot: 0x10, alpha: 1 });
  });
});

describe('element', () => {
  const box = { x: 1.234, y: 2, w: 30, h: 40 };
  const oval = { x: 5, y: 6, rx: 3, ry: 2 };
  const line = { d: 'M1 1L2 2', cap: 'round', join: 'miter' };

  it.each([
    [
      'a filled rect',
      { t: 'r', ...box },
      '<rect x="1.23" y="2" width="30" height="40" fill="#000001"/>',
    ],
    [
      'a rounded outline',
      { t: 's', ...box, rad: 4, sw: 1.5 },
      '<rect x="1.23" y="2" width="30" height="40" rx="4" fill="none" stroke="#000001" stroke-width="1.5"/>',
    ],
    [
      'a filled ellipse',
      { t: 'e', ...oval },
      '<ellipse cx="5" cy="6" rx="3" ry="2" fill="#000001"/>',
    ],
    [
      'an ellipse outline',
      { t: 'es', ...oval, sw: 1 },
      '<ellipse cx="5" cy="6" rx="3" ry="2" fill="none" stroke="#000001" stroke-width="1"/>',
    ],
    ['a filled path', { t: 'p', d: 'M1 1L2 2Z' }, '<path d="M1 1L2 2Z" fill="#000001"/>'],
    [
      'a stroked path with its cap and join',
      { t: 'ps', ...line, sw: 2 },
      '<path d="M1 1L2 2" fill="none" stroke="#000001" stroke-width="2" stroke-linecap="round" stroke-linejoin="miter"/>',
    ],
  ])('writes %s', (_, op, expected) => {
    // Arrange & Act
    const out = element(op, '#000001', 1);

    // Assert
    expect(out).toBe(expected);
  });

  it('carries a translucent colour as the opacity of what it paints, fill or stroke', () => {
    // Arrange
    const fill = { t: 'e', ...oval };
    const stroke = { t: 'es', ...oval, sw: 1 };

    // Act
    const filled = element(fill, '#000001', 0.12345);
    const stroked = element(stroke, '#000001', 0.5);

    // Assert
    expect(filled).toContain('fill="#000001" fill-opacity="0.123"/>');
    expect(stroked).toContain('stroke-width="1" stroke-opacity="0.5"/>');
    expect(stroked).not.toContain('fill-opacity');
  });

  it('writes text with its letter spacing and italic, escaping what XML reserves', () => {
    // Arrange
    const op = { ...label(INK, '<a> & "b"'), it: true };

    // Act
    const out = element(op, '#000001', 1);

    // Assert
    expect(out).toBe(
      '<text x="4" y="12" font-family="Inter" font-size="13" font-weight="400" letter-spacing="0.6"' +
        ' font-style="italic" fill="#000001" xml:space="preserve">&lt;a&gt; &amp; &quot;b&quot;</text>',
    );
  });

  it('refuses an operation it has no element for, naming it', () => {
    // Arrange
    const op = { t: 'img' };

    // Act & Assert
    expect(() => element(op, '#000001', 1)).toThrow('no SVG element for operation "img"');
  });
});

describe('renderTile', () => {
  it('writes the marker first and one palette slot per light and dark pair', () => {
    // Arrange
    const tables = createTables();
    const pairs = pairThemes(
      [rect(PAPER), rect(PAPER, 20), label(INK)],
      [rect(NIGHT), rect(NIGHT, 20), label(PAPER)],
    );

    // Act
    const { svg: out } = renderTile({
      key: 'templates__desktop__light__templates-page--default',
      size: [1280.4, 800],
      pairs,
      tables,
    });

    // Assert
    expect(out).toMatch(
      /^<svg [^>]*width="1280" height="800"[^>]*><text[^>]*>TILE:templates__desktop__light__templates-page--default<\/text>/,
    );
    expect(tables.palette).toEqual([
      ['#EEF3F1', '#0D1513'],
      ['#0F1B18', '#EEF3F1'],
    ]);
    expect(tables.styles).toEqual([0, 0.6]);
    expect(out).toContain('letter-spacing="0.6" fill="#000102"');
  });

  it('reports an image instead of drawing it', () => {
    // Arrange
    const tables = createTables();
    const img = {
      t: 'img',
      x: 0,
      y: 0,
      w: 10,
      h: 10,
      src: 'https://example.test/a.png',
      c: [0, 0, 0, 0],
    };

    // Act
    const { svg: out, undrawn } = renderTile({
      key: 'k',
      size: [10, 10],
      pairs: pairThemes([img], [img]),
      tables,
    });

    // Assert
    expect(undrawn).toEqual(['image https://example.test/a.png']);
    expect(out).not.toContain('<image');
  });
});

describe('lightPreview', () => {
  it('puts the light colours back and drops what only dark draws', () => {
    // Arrange
    const tables = createTables();
    const sun = { t: 'es', x: 5, y: 5, rx: 3, ry: 3, sw: 1.5, c: PAPER };
    const { svg: out } = renderTile({
      key: 'k',
      size: [10, 10],
      pairs: pairThemes([label(INK)], [label(PAPER), sun]),
      tables,
    });

    // Act
    const preview = lightPreview(out, tables.palette);

    // Assert
    expect(preview).not.toContain('TILE:');
    expect(preview).toContain('fill="#0F1B18"');
    expect(preview).not.toContain('<ellipse');
  });
});

/**
 * `extractPage` runs in the browser, so these stand a few SVG elements up as plain
 * objects carrying just what it reads: computed style, screen matrix, geometry.
 * The root is the <svg> itself; its box sits at (10, 20) and every shape's matrix
 * scales by 2 and moves by (30, 40), so a point (x, y) lands at (2x + 20, 2y + 20).
 */
type Style = Record<string, string>;
type Shape = Record<string, unknown> & { tagName: string; style: Style };
class FakeSvgElement {
  [key: string]: unknown;
}
const BASE: Style = {
  display: 'inline',
  visibility: 'visible',
  opacity: '1',
  fill: 'none',
  fillOpacity: '1',
  stroke: 'none',
  strokeOpacity: '1',
  strokeWidth: '0',
  vectorEffect: 'none',
  strokeLinecap: 'round',
  strokeLinejoin: 'miter',
  fontFamily: '"Inter", sans-serif',
  fontSize: '10px',
  fontWeight: '600',
  fontStyle: 'normal',
  textAnchor: 'middle',
};
const FILL = 'rgb(10, 20, 30)';
const STROKE = 'rgb(1, 2, 3)';
const SCALE_2 = { a: 2, b: 0, c: 0, d: 2, e: 30, f: 40 };
const val = (value: number) => ({ baseVal: { value } });
const shape = (tagName: string, style: Style, props: Record<string, unknown> = {}) =>
  Object.assign(new FakeSvgElement(), {
    tagName,
    style: { ...BASE, ...style },
    closest: () => null,
    getScreenCTM: () => SCALE_2,
    ...props,
  }) as Shape;
const along = (len: number, at: (l: number) => { x: number; y: number }) => ({
  getTotalLength: () => len,
  getPointAtLength: at,
});
const d = (xs: number[], y: number, moves: number[] = []) =>
  xs
    .map(
      (x, i) =>
        (i === 0 || moves.includes(i) ? 'M' : 'L') + `${x.toFixed(2)} ${y.toFixed(2)}`,
    )
    .join('');

function extractShapes(shapes: Shape[]) {
  const svgRoot = Object.assign(new FakeSvgElement(), {
    tagName: 'svg',
    style: BASE,
    parentElement: null,
    querySelectorAll: (sel: string) => (sel === '*' ? [] : shapes),
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 50 }),
  });
  for (const s of shapes) s.parentElement = svgRoot;
  vi.stubGlobal('SVGElement', FakeSvgElement);
  vi.stubGlobal('window', { scrollX: 0, scrollY: 0 });
  vi.stubGlobal('getComputedStyle', (el: { style: Style }) => el.style);
  vi.stubGlobal('document', {
    documentElement: {},
    head: { append: () => {} },
    querySelector: () => svgRoot,
    createElement: () => ({ getContext: () => ({}) }),
  });
  return extractPage({ fullPage: false, target: 'svg' }).ops;
}

describe('extractPage on SVG shapes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws an axis-aligned rect as a fill and a stroke, scaled into screen space', () => {
    // Arrange
    const rect = shape(
      'rect',
      {
        fill: FILL,
        stroke: STROKE,
        strokeWidth: '1.5',
        strokeOpacity: '0.5',
        opacity: '0.5',
      },
      { x: val(1), y: val(2), width: val(3), height: val(4), rx: val(0.5) },
    );

    // Act
    const ops = extractShapes([rect]);

    // Assert
    expect(ops).toEqual([
      { t: 'r', x: 22, y: 24, w: 6, h: 8, rad: 1, c: [10, 20, 30, 0.5] },
      { t: 's', x: 22, y: 24, w: 6, h: 8, rad: 1, sw: 3, c: [1, 2, 3, 0.25] },
    ]);
  });

  it('draws a circle and an ellipse, keeping a non-scaling stroke at its own width', () => {
    // Arrange
    const circle = shape(
      'circle',
      {
        fill: FILL,
        stroke: STROKE,
        strokeWidth: '1',
        vectorEffect: 'non-scaling-stroke',
      },
      { cx: val(5), cy: val(6), r: val(2) },
    );
    const ellipse = shape(
      'ellipse',
      { fill: FILL, fillOpacity: '0.5', stroke: STROKE },
      { cx: val(0), cy: val(0), rx: val(3), ry: val(1) },
    );

    // Act
    const ops = extractShapes([circle, ellipse]);

    // Assert
    expect(ops).toEqual([
      { t: 'e', x: 30, y: 32, rx: 4, ry: 4, c: [10, 20, 30, 1] },
      { t: 'es', x: 30, y: 32, rx: 4, ry: 4, sw: 1, c: [1, 2, 3, 1] },
      { t: 'e', x: 20, y: 20, rx: 6, ry: 2, c: [10, 20, 30, 0.5] },
    ]);
  });

  it('writes filled SVG text as one text operation and skips unfilled or blank text', () => {
    // Arrange
    const text = (style: Style, textContent: string) =>
      shape('text', style, {
        textContent,
        getStartPositionOfChar: () => ({ x: 1, y: 5 }),
        getBoundingClientRect: () => ({ left: 50 }),
      });

    // Act
    const ops = extractShapes([
      text({ fill: FILL }, '  Hi  '),
      text({}, 'unfilled'),
      text({ fill: FILL }, '   '),
    ]);

    // Assert
    expect(ops).toEqual([
      {
        t: 't',
        x: 40,
        y: 30,
        s: 'Hi',
        lead: 0,
        ff: 'Inter',
        fs: 20,
        fw: '600',
        it: false,
        ls: 0,
        c: [10, 20, 30, 1],
        anchor: 'middle',
      },
    ]);
  });

  it('joins the vertices of a line, polyline and polygon, closing only the polygon', () => {
    // Arrange
    const pts = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    const line = shape(
      'line',
      { stroke: STROKE, strokeWidth: '1' },
      {
        x1: val(0),
        y1: val(0),
        x2: val(1),
        y2: val(1),
        ...along(1.4, () => ({ x: 0, y: 0 })),
      },
    );
    const polyline = shape(
      'polyline',
      { fill: FILL },
      { points: pts, ...along(2, () => ({ x: 0, y: 0 })) },
    );
    const polygon = shape(
      'polygon',
      { fill: FILL },
      { points: pts, ...along(3, () => ({ x: 0, y: 0 })) },
    );

    // Act
    const ops = extractShapes([line, polyline, polygon]);

    // Assert
    expect(ops).toEqual([
      {
        t: 'ps',
        d: 'M20.00 20.00L22.00 22.00',
        sw: 2,
        cap: 'round',
        join: 'miter',
        c: [1, 2, 3, 1],
      },
      { t: 'p', d: 'M20.00 20.00L22.00 20.00L20.00 22.00', c: [10, 20, 30, 1] },
      { t: 'p', d: 'M20.00 20.00L22.00 20.00L20.00 22.00Z', c: [10, 20, 30, 1] },
    ]);
  });

  it('samples a closed single-subpath path at sixteen steps at least and closes it', () => {
    // Arrange
    const path = shape(
      'path',
      { fill: FILL },
      { getAttribute: () => 'M0 0L4 0z', ...along(4, (l) => ({ x: l, y: 0 })) },
    );

    // Act
    const ops = extractShapes([path]);

    // Assert
    const xs = Array.from({ length: 17 }, (_, i) => 20 + i / 2);
    expect(ops).toEqual([{ t: 'p', d: d(xs, 20) + 'Z', c: [10, 20, 30, 1] }]);
  });

  it('lifts the pen across a jump only when the path has several subpaths, and never closes those', () => {
    // Arrange
    const at = (l: number) => ({ x: l <= 1 ? l : 9 + l, y: 0 });
    const multi = shape(
      'path',
      { fill: FILL },
      { getAttribute: () => 'M0 0L1 0M10 0L11 0z', ...along(2, at) },
    );
    const single = shape(
      'path',
      { fill: FILL },
      { getAttribute: () => 'M0 0L11 0', ...along(2, at) },
    );

    // Act
    const ops = extractShapes([multi, single]);

    // Assert
    const xs = Array.from({ length: 17 }, (_, i) => 2 * at((2 * i) / 16).x + 20);
    expect(ops).toEqual([
      { t: 'p', d: d(xs, 20, [9]), c: [10, 20, 30, 1] },
      { t: 'p', d: d(xs, 20), c: [10, 20, 30, 1] },
    ]);
  });

  it('caps a long path at 4000 samples', () => {
    // Arrange
    const path = shape(
      'path',
      { fill: FILL },
      { getAttribute: () => '', ...along(5000, (l) => ({ x: l, y: 0 })) },
    );

    // Act
    const ops = extractShapes([path]);

    // Assert
    expect(ops[0].d.split('L')).toHaveLength(4001);
  });

  it('samples a rotated rect as a path, since only an axis-aligned one stays a rect', () => {
    // Arrange
    const rect = shape(
      'rect',
      { fill: FILL },
      {
        getScreenCTM: () => ({ a: 0, b: 1, c: -1, d: 0, e: 0, f: 0 }),
        getAttribute: () => null,
        ...along(16, (l) => ({ x: l, y: 0 })),
      },
    );

    // Act
    const ops = extractShapes([rect]);

    // Assert
    const xs = Array.from({ length: 17 }, (_, i) => i);
    expect(ops).toEqual([
      {
        t: 'p',
        d: xs.map((x, i) => (i ? 'L' : 'M') + `-10.00 ${(x - 20).toFixed(2)}`).join(''),
        c: [10, 20, 30, 1],
      },
    ]);
  });

  it('draws nothing for a hidden shape, one with no matrix, no length, no length API or no paint', () => {
    // Arrange
    const line = { x1: val(0), y1: val(0), x2: val(1), y2: val(1) };
    const shapes = [
      shape(
        'line',
        { fill: FILL, visibility: 'hidden' },
        { ...line, ...along(1, () => ({ x: 0, y: 0 })) },
      ),
      shape(
        'line',
        { fill: FILL },
        { ...line, getScreenCTM: () => null, ...along(1, () => ({ x: 0, y: 0 })) },
      ),
      shape('line', { fill: FILL }, { ...line, ...along(0, () => ({ x: 0, y: 0 })) }),
      shape('line', { fill: FILL }, line),
      shape('line', { stroke: STROKE }, { ...line, ...along(1, () => ({ x: 0, y: 0 })) }),
    ];

    // Act
    const ops = extractShapes(shapes);

    // Assert
    expect(ops).toEqual([]);
  });
});

/**
 * A text node is measured one character at a time through a Range, so these stand
 * a root element up with one text child and a Range whose rect for character i
 * comes from `at(i)`. The root's box sits at (10, 20), so a viewport point (x, y)
 * lands at (x - 10, y - 20); every font's ascent measures 8.
 */
type CharRect = { left: number; top: number; width: number; height: number };
const TEXT_STYLE: Style = {
  display: 'block',
  visibility: 'visible',
  opacity: '1',
  overflowX: 'visible',
  overflowY: 'visible',
  clipPath: 'none',
  backgroundColor: 'transparent',
  backgroundImage: 'none',
  borderTopStyle: 'none',
  borderRightStyle: 'none',
  borderBottomStyle: 'none',
  borderLeftStyle: 'none',
  color: FILL,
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
  position: 'static',
  boxShadow: 'none',
  outlineStyle: 'none',
  outlineWidth: '0px',
  borderRightWidth: '0px',
  paddingRight: '0px',
};
// Character i sits 5px wide on the first line, starting at the root's left edge.
const inRow = (i: number, top = 20, from = 0): CharRect => ({
  left: 10 + (i - from) * 5,
  top,
  width: 5,
  height: 10,
});
const glyph = (s: string, x: number, y: number) => ({
  t: 't',
  x,
  y,
  s,
  lead: 0,
  ff: 'Inter',
  fs: 10,
  fw: '600',
  it: false,
  ls: 0,
  c: [10, 20, 30, 1],
});

type Sibling = { data: string; tagName?: string; id?: string; className?: string };
const textElement = (data: string, style: Style, extra: Partial<Sibling> = {}) => ({
  tagName: 'DIV',
  id: '',
  className: '',
  ...extra,
  style: { ...TEXT_STYLE, ...style },
  parentElement: null,
  childNodes: [{ nodeType: 3, data }],
  querySelectorAll: () => [],
  contains: () => false,
  getBoundingClientRect: () => ({
    left: 10,
    top: 20,
    width: 100,
    height: 50,
    right: 110,
    bottom: 70,
  }),
});

/** `siblings` stand beside the root in `document.body`, as a portal does. */
function extractText(
  data: string,
  at: (i: number) => CharRect | null = inRow,
  style: Style = {},
  siblings?: Sibling[],
) {
  const root = textElement(data, style);
  const body = siblings && {
    children: [
      root,
      ...siblings.map(({ data: d, ...extra }) => textElement(d, {}, extra)),
    ],
  };
  return extractFrom(root, at, body);
}

/** Runs extractPage over `root`; a pseudo-element's style is read from `pseudo`. */
function extractFrom(
  root: object,
  at: (i: number) => CharRect | null = inRow,
  body?: { children: object[] },
) {
  let index = 0;
  vi.stubGlobal('SVGElement', FakeSvgElement);
  vi.stubGlobal('window', { scrollX: 0, scrollY: 0 });
  vi.stubGlobal(
    'getComputedStyle',
    (el: { style: Style; pseudo?: Record<string, Style> }, where?: string) =>
      (where && el.pseudo?.[where]) || el.style,
  );
  vi.stubGlobal('document', {
    documentElement: {},
    head: { append: () => {} },
    querySelector: () => root,
    body,
    createElement: () => ({
      getContext: () => ({
        // Every character measures 5px wide.
        measureText: (str: string) => ({
          width: str.length * 5,
          fontBoundingBoxAscent: 8,
          fontBoundingBoxDescent: 2,
        }),
      }),
    }),
    createRange: () => ({
      setStart: (_: unknown, i: number) => {
        index = i;
      },
      setEnd: () => {},
      getClientRects: () => {
        const r = at(index);
        return r ? [{ ...r, right: r.left + r.width }] : [];
      },
    }),
  });
  return extractPage({ fullPage: false, target: 'div' }).ops;
}

/** An element child of a faked tree, as walk() meets it among childNodes. */
const child = (data: string, extra: Record<string, unknown> = {}) => ({
  ...textElement(data, {}),
  nodeType: 1,
  ...extra,
});

describe('extractPage on text', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('writes a line of text as one operation, collapsing its runs of whitespace', () => {
    // Arrange
    const data = 'Ab \t cd ';

    // Act
    const ops = extractText(data, inRow, { opacity: '0.5' });

    // Assert
    expect(ops).toEqual([{ ...glyph('Ab cd', 0, 8), c: [10, 20, 30, 0.5] }]);
  });

  it('starts a new line where the top moves or the pen jumps back, never opening one on whitespace', () => {
    // Arrange: "one" and its space on line 1; a space that wrapped to line 2, then
    // "two" further right than line 1 ended; "six" back at line 2's left edge, as a
    // second column would.
    const data = 'one  twosix';
    const at = (i: number) =>
      i <= 3 ? inRow(i) : i <= 7 ? inRow(i, 32) : inRow(i, 32, 8);

    // Act
    const ops = extractText(data, at);

    // Assert
    expect(ops).toEqual([glyph('one', 0, 8), glyph('two', 25, 20), glyph('six', 0, 20)]);
  });

  it('skips a character with no box, a collapsed whitespace and one centred outside the clip', () => {
    // Arrange: the root clips to its own box, (0, 0)–(100, 50) once scrolled in.
    const data = 'a\nbLRTUc';
    const outside: Record<string, CharRect> = {
      L: { left: 4, top: 20, width: 10, height: 10 },
      R: { left: 106, top: 20, width: 10, height: 10 },
      T: { left: 20, top: 10, width: 5, height: 10 },
      U: { left: 20, top: 66, width: 5, height: 10 },
    };
    const at = (i: number) => {
      const ch = data.charAt(i);
      if (ch === 'b') return null;
      if (ch === '\n') return { ...inRow(i), width: 0 };
      return outside[ch] ?? inRow(i);
    };

    // Act
    const ops = extractText(data, at, { overflowX: 'hidden' });

    // Assert
    expect(ops).toEqual([glyph('ac', 0, 8)]);
  });

  it('applies the text transform and carries the font, its style and its letter spacing', () => {
    // Arrange
    const styles: Style[] = [
      { textTransform: 'uppercase', fontStyle: 'italic', letterSpacing: '1.5px' },
      { textTransform: 'lowercase', fontFamily: "'Mono', monospace", letterSpacing: 'x' },
      { textTransform: 'capitalize' },
    ];

    // Act
    const ops = styles.flatMap((style) => extractText('MiXed', inRow, style));

    // Assert
    expect(ops).toEqual([
      { ...glyph('MIXED', 0, 8), it: true, ls: 1.5 },
      { ...glyph('mixed', 0, 8), ff: 'Mono' },
      glyph('MiXed', 0, 8),
    ]);
  });

  it('writes nothing for blank text, a transparent colour or a hidden parent', () => {
    // Arrange
    const cases: [string, Style][] = [
      [' \n\t ', {}],
      ['Hi', { color: 'transparent' }],
      ['Hi', { visibility: 'hidden' }],
    ];

    // Act
    const ops = cases.flatMap(([data, style]) => extractText(data, inRow, style));

    // Assert
    expect(ops).toEqual([]);
  });
});

describe('extractPage on what a closed <details> hides', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws only the summary of a closed details, and all of an open one', () => {
    // Arrange: the hidden rows keep their boxes in a closed details, as Chrome lays them out.
    const details = (open: boolean) => ({
      ...textElement('', {}),
      tagName: 'DETAILS',
      open,
      childNodes: [child('More', { tagName: 'SUMMARY' }), child('Rows')],
    });

    // Act
    const closed = extractFrom(details(false));
    const opened = extractFrom(details(true));

    // Assert
    expect(closed.map((op: { s?: string }) => op.s)).toEqual(['More']);
    expect(opened.map((op: { s?: string }) => op.s)).toEqual(['More', 'Rows']);
  });
});

describe('extractPage on a text field', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const field = (extra: Record<string, unknown>) =>
    child('', {
      tagName: 'INPUT',
      type: 'search',
      value: '',
      placeholder: 'PostTemplate…',
      style: { ...TEXT_STYLE, borderLeftWidth: '1px', paddingLeft: '8px' },
      pseudo: { '::placeholder': { ...TEXT_STYLE, color: STROKE } },
      ...extra,
    });
  const inField = (s: string, c: number[]) => ({
    ...glyph(s, 9, 28),
    c,
  });

  it("draws an empty field's placeholder in its placeholder colour, centred after border and padding", () => {
    // Arrange
    const root = { ...textElement('', {}), childNodes: [field({})] };

    // Act
    const ops = extractFrom(root);

    // Assert: from the root's corner, x 1 + 8 and baseline (50 - 8 - 2) / 2 + 8.
    expect(ops).toEqual([inField('PostTemplate…', [1, 2, 3, 1])]);
  });

  it("draws a filled field's value in its own colour instead of the placeholder", () => {
    // Arrange
    const root = { ...textElement('', {}), childNodes: [field({ value: 'Dialog' })] };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(ops).toEqual([inField('Dialog', [10, 20, 30, 1])]);
  });

  it("starts a centred field's text at half the width its content box leaves spare", () => {
    // Arrange: a content box from 1 + 8 to 100 - 1 - 8, 82px, holding 30px of text.
    const style = {
      ...TEXT_STYLE,
      borderLeftWidth: '1px',
      paddingLeft: '8px',
      borderRightWidth: '1px',
      paddingRight: '8px',
      textAlign: 'center',
    };
    const root = {
      ...textElement('', {}),
      childNodes: [field({ value: 'Dialog', style })],
    };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(ops).toEqual([{ ...inField('Dialog', [10, 20, 30, 1]), x: 9 + 26 }]);
  });

  it.each([
    ['a password', { type: 'password', value: 'secret' }],
    ['a field with no value and no placeholder', { placeholder: '' }],
  ])('draws no text for %s', (_, extra) => {
    // Arrange
    const root = { ...textElement('', {}), childNodes: [field(extra)] };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(ops).toEqual([]);
  });
});

describe('extractPage beyond the capture target', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws what a portal paints into the body after the target, so a modal lands on top', () => {
    // Arrange: a dialog portalled beside the root, Storybook's own sibling and a script.
    const siblings: Sibling[] = [
      { data: 'Over', className: 'ds-dialog' },
      { data: 'Docs', id: 'storybook-docs' },
      { data: 'Wrap', className: 'sb-wrapper' },
      { data: 'code', tagName: 'SCRIPT' },
    ];

    // Act
    const ops = extractText('Page', inRow, {}, siblings);

    // Assert
    expect(ops).toEqual([glyph('Page', 0, 8), glyph('Over', 0, 8)]);
  });

  it('reads a colour color-mix() computed, its 0–1 channels scaled to 0–255', () => {
    // Arrange
    const style = { color: 'color(srgb 0.5 0 1 / 0.87)' };

    // Act
    const ops = extractText('Hi', inRow, style);

    // Assert
    expect(ops).toEqual([{ ...glyph('Hi', 0, 8), c: [128, 0, 255, 0.87] }]);
  });
});

describe('extractPage on a textarea', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // 100 x 50 at the root's corner; its content box starts at (1 + 8, 1 + 4) and is
  // 100 - 2 * 9 = 82px wide, 16 characters of 5px; a line is 15px tall.
  const area = (extra: Record<string, unknown>) =>
    child('', {
      tagName: 'TEXTAREA',
      type: 'textarea',
      value: '',
      placeholder: 'Add a note',
      style: {
        ...TEXT_STYLE,
        borderLeftWidth: '1px',
        borderRightWidth: '1px',
        borderTopWidth: '1px',
        borderBottomWidth: '1px',
        paddingLeft: '8px',
        paddingRight: '8px',
        paddingTop: '4px',
        paddingBottom: '4px',
        lineHeight: '15px',
      },
      pseudo: { '::placeholder': { ...TEXT_STYLE, color: STROKE } },
      ...extra,
    });
  // The first line's baseline: 5 + (15 - 8 - 2) / 2 + 8.
  const inArea = (s: string, line: number, c: number[]) => ({
    ...glyph(s, 9, 15.5 + 15 * line),
    c,
  });

  it("draws an empty textarea's placeholder in its placeholder colour, and a filled one's value", () => {
    // Arrange
    const empty = { ...textElement('', {}), childNodes: [area({})] };
    const filled = { ...textElement('', {}), childNodes: [area({ value: 'Fixed' })] };

    // Act
    const ops = [...extractFrom(empty), ...extractFrom(filled)];

    // Assert
    expect(ops).toEqual([
      inArea('Add a note', 0, [1, 2, 3, 1]),
      inArea('Fixed', 0, [10, 20, 30, 1]),
    ]);
  });

  it('gives one operation per line, broken at its width, at its newlines and inside a word wider than the box', () => {
    // Arrange
    const value = 'the quick brown fox\nAbcdefghijklmnopq';
    const root = { ...textElement('', {}), childNodes: [area({ value })] };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(ops.map((op: { s: string; y: number }) => [op.s, op.y])).toEqual([
      ['the quick brown', 15.5],
      ['fox', 30.5],
      ['Abcdefghijklmnop', 45.5],
    ]);
  });
});

describe('extractPage on paint order', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const ICON = 'rgb(200, 0, 0)';
  const FIELD = 'rgb(0, 200, 0)';
  const box = (background: string, style: Style = {}, extra = {}) =>
    child('', {
      style: { ...TEXT_STYLE, backgroundColor: background, ...style },
      ...extra,
    });
  const fills = (ops: { t: string; c: number[] }[]) =>
    ops.filter((op) => op.t === 'r').map((op) => op.c);

  it('draws an absolutely placed icon before a select after the select it sits on', () => {
    // Arrange
    const select = box(
      FIELD,
      { borderLeftWidth: '0px', paddingLeft: '8px' },
      { tagName: 'SELECT', options: [{ text: 'All' }], selectedIndex: 0 },
    );
    const icon = box(ICON, { position: 'absolute' });
    const root = { ...textElement('', {}), childNodes: [icon, select] };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(fills(ops)).toEqual([
      [0, 200, 0, 1],
      [200, 0, 0, 1],
    ]);
  });

  it('orders positioned siblings by z-index, a negative one under the rest', () => {
    // Arrange
    const under = box('rgb(1, 0, 0)', { position: 'relative', zIndex: '-1' });
    const top = box('rgb(4, 0, 0)', { position: 'absolute', zIndex: '2' });
    const middle = box('rgb(3, 0, 0)', { position: 'absolute', zIndex: 'auto' });
    const flow = box('rgb(2, 0, 0)');
    const root = { ...textElement('', {}), childNodes: [top, under, middle, flow] };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(fills(ops).map((c) => c[0])).toEqual([1, 2, 3, 4]);
  });
});

describe('extractPage on a select', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const select = (style: Style) =>
    child('', {
      tagName: 'SELECT',
      options: [{ text: 'All' }],
      selectedIndex: 0,
      style: { ...TEXT_STYLE, borderLeftWidth: '0px', paddingLeft: '8px', ...style },
    });

  it.each([
    ['a native select', {}, ['t', 'ps']],
    ['a select with appearance: none', { appearance: 'none' }, ['t']],
  ])('draws its own chevron for %s only', (_, style, kinds) => {
    // Arrange
    const root = { ...textElement('', {}), childNodes: [select(style)] };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(ops.map((op: { t: string }) => op.t)).toEqual(kinds);
  });
});

describe('extractPage on opacity', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fades a button with a label as one group, what it holds at its own alpha', () => {
    // Arrange
    const button = child('Save', {
      tagName: 'BUTTON',
      style: { ...TEXT_STYLE, opacity: '0.5', backgroundColor: STROKE },
    });
    const root = { ...textElement('', {}), childNodes: [button] };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(ops).toEqual([
      {
        t: 'o',
        x: 0,
        y: 0,
        w: 100,
        h: 50,
        o: 0.5,
        c: null,
        ops: [
          { t: 'r', x: 0, y: 0, w: 100, h: 50, rad: 0, c: [1, 2, 3, 1] },
          glyph('Save', 0, 8),
        ],
      },
    ]);
  });

  it('multiplies a faded group inside a faded element with nothing else into one', () => {
    // Arrange
    const button = child('Save', {
      tagName: 'BUTTON',
      style: { ...TEXT_STYLE, opacity: '0.5', backgroundColor: STROKE },
    });
    const wrapper = {
      ...child('', { style: { ...TEXT_STYLE, opacity: '0.5' } }),
      childNodes: [button],
    };
    const root = { ...textElement('', {}), childNodes: [wrapper] };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ t: 'o', o: 0.25 });
    expect(ops[0].ops.map((op: { c: number[] }) => op.c[3])).toEqual([1, 1]);
  });

  it('draws nothing of an element at opacity 0', () => {
    // Arrange
    const button = child('Save', { style: { ...TEXT_STYLE, opacity: '0' } });
    const root = { ...textElement('', {}), childNodes: [button] };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(ops).toEqual([]);
  });
});

describe('extractPage on a pill', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("limits a rounded border's radius to half of its own box, as the background's", () => {
    // Arrange: 100 x 50 with a 9999px radius and a 1px border.
    const border = {
      borderTopLeftRadius: '9999px',
      backgroundColor: FILL,
      ...Object.fromEntries(
        ['Top', 'Right', 'Bottom', 'Left'].flatMap((s) => [
          [`border${s}Style`, 'solid'],
          [`border${s}Width`, '1px'],
          [`border${s}Color`, STROKE],
        ]),
      ),
    };
    const root = {
      ...textElement('', {}),
      childNodes: [child('', { style: { ...TEXT_STYLE, ...border } })],
    };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(
      ops.map((op: { t: string; h: number; rad: number }) => [op.t, op.h, op.rad]),
    ).toEqual([
      ['r', 50, 25],
      ['s', 49, 24.5],
    ]);
  });
});

describe('a faded group in the tile', () => {
  const group = (ops: object[]) => ({
    t: 'o',
    x: 0,
    y: 0,
    w: 10,
    h: 10,
    o: 0.5,
    c: null,
    ops,
  });

  it('keeps an operation only dark draws inside its group', () => {
    // Arrange
    const sun = { t: 'es', x: 5, y: 5, rx: 3, ry: 3, sw: 1.5, c: PAPER };

    // Act
    const pairs = pairThemes([group([rect(PAPER)])], [group([rect(NIGHT), sun])]);

    // Assert
    expect(pairs).toHaveLength(1);
    expect(
      pairs[0].pairs.map((p: { flag: number; op: { t: string } }) => [p.op.t, p.flag]),
    ).toEqual([
      ['r', 0],
      ['es', 2],
    ]);
  });

  it('writes a group as one <g> at its opacity around what it holds', () => {
    // Arrange
    const tables = createTables();
    const pairs = pairThemes(
      [group([rect(PAPER), label(INK)])],
      [group([rect(NIGHT), label(PAPER)])],
    );

    // Act
    const { svg: out } = renderTile({ key: 'k', size: [10, 10], pairs, tables });

    // Assert
    expect(out).toMatch(
      /<g opacity="0.5"><rect [^>]*fill="#000001"\/><text [^>]*>Models<\/text><\/g><\/svg>$/,
    );
  });
});

describe('extractPage on outlines and ring shadows', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const strokes = (ops: { t: string }[]) => ops.filter((op) => op.t === 's');
  const ringed = (boxShadow: string, style: Style = {}) =>
    child('', { style: { ...TEXT_STYLE, boxShadow, ...style } });

  it('draws a solid outline as one stroke outside its offset, after what its element holds', () => {
    // Arrange: 100 x 50 at the root's corner, a 2px outline 1px off it.
    const outlined = child('Hi', {
      style: {
        ...TEXT_STYLE,
        outlineStyle: 'solid',
        outlineWidth: '2px',
        outlineOffset: '1px',
        outlineColor: STROKE,
      },
    });
    const root = { ...textElement('', {}), childNodes: [outlined] };

    // Act
    const ops = extractFrom(root);

    // Assert: the stroke's middle is 1 + 2 / 2 px outside the box.
    expect(ops).toEqual([
      glyph('Hi', 0, 8),
      { t: 's', x: -2, y: -2, w: 104, h: 54, rad: 0, sw: 2, c: [1, 2, 3, 1] },
    ]);
  });

  it('draws a ring shadow outside the box and an inset one inside its border, and no blurred or offset shadow', () => {
    // Arrange
    const border = Object.fromEntries(
      ['Top', 'Right', 'Bottom', 'Left'].flatMap((s) => [
        [`border${s}Style`, 'solid'],
        [`border${s}Width`, '1px'],
        [`border${s}Color`, FILL],
      ]),
    );
    const root = {
      ...textElement('', {}),
      childNodes: [
        ringed(`${STROKE} 0px 0px 0px 2px`),
        ringed(`${STROKE} 0px 0px 0px 2px inset`, border),
        ringed(`${STROKE} 0px 0px 4px 2px`),
        ringed(`${STROKE} 2px 2px 0px 0px`),
      ],
    };

    // Act
    const ops = extractFrom(root);

    // Assert: the outer ring covers 2px outside the box, the inset one 1px to 3px in.
    expect(strokes(ops)).toEqual([
      { t: 's', x: -1, y: -1, w: 102, h: 52, rad: 0, sw: 2, c: [1, 2, 3, 1] },
      { t: 's', x: 2, y: 2, w: 96, h: 46, rad: 0, sw: 2, c: [1, 2, 3, 1] },
    ]);
  });
});

describe('extractPage on a rounded box its clip cuts', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws the rounded box as a path inside the clip, keeping the corner the clip leaves', () => {
    // Arrange: a 100 x 50 box with a 10px radius, in a parent clipping it at x 50.
    const rounded = child('', {
      style: { ...TEXT_STYLE, backgroundColor: FILL, borderTopLeftRadius: '10px' },
    });
    const clipper = child('', {
      style: { ...TEXT_STYLE, overflowX: 'hidden' },
      childNodes: [rounded],
      getBoundingClientRect: () => ({
        left: 10,
        top: 20,
        width: 50,
        height: 50,
        right: 60,
        bottom: 70,
      }),
    });
    Object.assign(rounded, { parentElement: clipper });
    const root = { ...textElement('', {}), childNodes: [clipper] };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ t: 'p', c: [10, 20, 30, 1] });
    const points = [...ops[0].d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({
      x: Number(m[1]),
      y: Number(m[2]),
    }));
    expect(points.every(({ x, y }) => x >= 0 && x <= 50 && y >= 0 && y <= 50)).toBe(true);
    expect(Math.max(...points.map(({ x }) => x))).toBe(50);
    expect(points).not.toContainEqual({ x: 0, y: 0 });
    expect(points).toContainEqual({ x: 0, y: 10 });
  });
});

describe('extractPage on what a line of text carries', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps an emoji of several code units whole', () => {
    // Arrange: the browser gives a range starting inside a character no box.
    const data = '\u{1F44D}\u{1F3FD} ok';
    const at = (i: number) => (/[\uDC00-\uDFFF]/.test(data.charAt(i)) ? null : inRow(i));

    // Act
    const ops = extractText(data, at);

    // Assert
    expect(ops).toEqual([glyph('\u{1F44D}\u{1F3FD} ok', 0, 8)]);
  });

  it.each([
    [
      'ends a line wider than its box in an ellipsis',
      'Hello world, again and again',
      'Hello world, again…',
    ],
    [
      'leaves a line as wide as its box as it is',
      'Twenty characters ok',
      'Twenty characters ok',
    ],
  ])('%s', (_, data, expected) => {
    // Arrange: characters of 5px in a box 100px wide; the ellipsis is 5px.
    const style = { textOverflow: 'ellipsis', overflowX: 'hidden' };
    const root = {
      ...textElement(data, style),
      scrollWidth: Math.max(100, data.length * 5),
      clientWidth: 100,
    };

    // Act
    const ops = extractFrom(root);

    // Assert
    expect(ops.map((op: { s: string }) => op.s)).toEqual([expected]);
  });

  it("strikes struck text with a rectangle in the decoration's colour", () => {
    // Arrange
    const style = { textDecorationLine: 'line-through', textDecorationColor: STROKE };

    // Act
    const ops = extractText('Hi', inRow, style);

    // Assert: a third of the 8px ascent over the baseline, a tenth of 10px thick.
    expect(ops).toEqual([
      glyph('Hi', 0, 8),
      { t: 'r', x: 0, y: 4, w: 10, h: 1, rad: 0, c: [1, 2, 3, 1] },
    ]);
  });

  it('does not strike an inline block inside struck text', () => {
    // Arrange
    const badge = child('Hi', { style: { ...TEXT_STYLE, display: 'inline-block' } });
    const struck = {
      ...textElement('', { textDecorationLine: 'line-through' }),
      childNodes: [badge],
    };
    Object.assign(badge, { parentElement: struck });

    // Act
    const ops = extractFrom(struck);

    // Assert
    expect(ops).toEqual([glyph('Hi', 0, 8)]);
  });

  it('moves a lone tabular figure by half the width its box leaves spare, and two figures not', () => {
    // Arrange: each figure's box is 8px wide and its ink 5px.
    const style = { fontVariantNumeric: 'tabular-nums' };
    const at = (i: number) => ({ ...inRow(i), left: 10 + i * 8, width: 8 });

    // Act
    const ops = [...extractText('7', at, style), ...extractText('42', at, style)];

    // Assert
    expect(ops.map((op: { x: number }) => op.x)).toEqual([1.5, 0]);
  });
});

describe('a colour whose opacity differs between the themes', () => {
  const fills = (out: string) =>
    [
      ...out.matchAll(/<rect [^>]*fill="(#[0-9a-f]{6})"(?: fill-opacity="([\d.]+)")?/g),
    ].map((m) => [readSentinel(m[1]).flag, Number(m[2] ?? 1)]);

  it.each([
    [
      'one element per theme where the opacities differ',
      0.8,
      [
        [1, 0.5],
        [2, 0.8],
      ],
    ],
    ['one element for both where they match', 0.5, [[0, 0.5]]],
  ])('writes %s', (_, darkAlpha, expected) => {
    // Arrange
    const tables = createTables();
    const pairs = pairThemes(
      [rect([238, 243, 241, 0.5])],
      [rect([13, 21, 19, darkAlpha])],
    );

    // Act
    const { svg: out } = renderTile({ key: 'k', size: [10, 10], pairs, tables });

    // Assert
    expect(fills(out)).toEqual(expected);
  });
});
