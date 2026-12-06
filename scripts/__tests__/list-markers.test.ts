import { afterEach, describe, expect, it, vi } from 'vitest';

// @ts-expect-error — plain .mjs that runs in the browser, no declaration file.
import { materializeMarkers } from '../pen/tiles-from-dom/list-markers.mjs';

/**
 * A counter's number is generated content no DOM API exposes as text, so
 * tiles-from-dom restates it as a literal before it walks the page. These stand a
 * small document up in place of the browser's and read the style sheet the
 * function appends: one rule per element it restated.
 */
type Styles = Record<string, string>;
type Node = {
  tagName: string;
  styles: Record<string, Styles>;
  attrs: Record<string, string>;
  parentElement: Node | null;
  children: Node[];
  start?: number;
  value?: number;
  setAttribute: (name: string, value: string) => void;
  hasAttribute: (name: string) => boolean;
  querySelectorAll: () => Node[];
};

const BLOCK: Styles = {
  display: 'block',
  content: 'normal',
  counterReset: 'none',
  counterIncrement: 'none',
  listStylePosition: 'outside',
  listStyleType: 'none',
  listStyleImage: 'none',
};
const MARKER: Styles = {
  color: 'rgb(10, 20, 30)',
  'font-family': '"Inter", sans-serif',
  'font-size': '16px',
  'font-style': 'normal',
  'font-weight': '400',
  'font-variant-numeric': 'tabular-nums',
};

function node(
  styles: Styles = {},
  pseudo: Record<string, Styles> = {},
  extra: Partial<Node> = {},
): Node {
  const attrs: Record<string, string> = {};
  const self: Node = {
    tagName: 'DIV',
    styles: { '': { ...BLOCK, ...styles }, ...pseudo },
    attrs,
    parentElement: null,
    children: [],
    setAttribute: (name, value) => {
      attrs[name] = value;
    },
    hasAttribute: (name) => name in attrs,
    querySelectorAll: () => descendants(self),
    ...extra,
  };
  return self;
}
function descendants(n: Node): Node[] {
  return n.children.flatMap((c) => [c, ...descendants(c)]);
}
function tree(parent: Node, ...kids: Node[]): Node {
  parent.children = kids;
  for (const kid of kids) kid.parentElement = parent;
  return parent;
}
const item = (styles: Styles = {}, extra: Partial<Node> = {}) =>
  node(
    {
      display: 'list-item',
      listStylePosition: 'inside',
      listStyleType: 'decimal',
      ...styles,
    },
    { '::marker': MARKER },
    { tagName: 'LI', ...extra },
  );

/** Runs the function over `root` and returns the rules it appended. */
function materialize(root: Node) {
  let sheet: { textContent: string } | undefined;
  vi.stubGlobal('getComputedStyle', (el: Node, pseudo = '') => {
    const s = el.styles[pseudo] ?? { content: 'none' };
    return { ...s, getPropertyValue: (prop: string) => s[prop] ?? '' };
  });
  vi.stubGlobal('document', {
    documentElement: root,
    querySelectorAll: () => [root, ...descendants(root)],
    createElement: () => ({ textContent: '' }),
    head: {
      append: (s: { textContent: string }) => {
        sheet = s;
      },
    },
  });
  const counts = materializeMarkers();
  return { counts, rules: sheet ? sheet.textContent.split('\n') : [] };
}

describe('materializeMarkers on counter() content', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('restates a counter as the number its scope has reached at the element drawing it', () => {
    // Arrange: a list that resets `tour`, three steps that increment it, and a title in
    // the second step whose ::before draws the counter with a full stop.
    const titles = [0, 1, 2].map(() =>
      node({}, { '::before': { content: 'counter(tour) ". "' } }),
    );
    const steps = titles.map((t) => tree(node({ counterIncrement: 'tour 1' }), t));
    const list = tree(node({ counterReset: 'tour 0' }), ...steps);

    // Act
    const { counts, rules } = materialize(list);

    // Assert
    expect(counts).toEqual({ counters: 3, markers: 0 });
    expect(rules).toEqual([
      '[data-pz-counter-before="0"]::before{content:"1. "!important}',
      '[data-pz-counter-before="1"]::before{content:"2. "!important}',
      '[data-pz-counter-before="2"]::before{content:"3. "!important}',
    ]);
    expect(titles[1]?.attrs).toEqual({ 'data-pz-counter-before': '1' });
  });

  it('formats the counter in the style it names, and starts from the reset value', () => {
    // Arrange
    const a = node({}, { '::after': { content: '"(" counter(n, upper-roman) ")"' } });
    const b = node(
      { counterIncrement: 'n 2' },
      { '::after': { content: 'counter(n, lower-alpha)' } },
    );
    const root = tree(node({ counterReset: 'n 3' }), a, b);

    // Act
    const { rules } = materialize(root);

    // Assert
    expect(rules).toEqual([
      '[data-pz-counter-after="0"]::after{content:"(III)"!important}',
      '[data-pz-counter-after="1"]::after{content:"e"!important}',
    ]);
  });

  it('leaves literal content and an element with no generated content alone', () => {
    // Arrange
    const root = tree(node(), node({}, { '::before': { content: '"→ "' } }), node());

    // Act
    const { counts, rules } = materialize(root);

    // Assert
    expect(counts).toEqual({ counters: 0, markers: 0 });
    expect(rules).toEqual([]);
  });
});

describe('materializeMarkers on list markers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('turns an inside marker off and draws its text as a ::before in the marker’s style', () => {
    // Arrange: an ordered list starting at 3.
    const items = [item(), item()];
    const list = tree(node({}, {}, { tagName: 'OL', start: 3 }), ...items);

    // Act
    const { counts, rules } = materialize(list);

    // Assert
    expect(counts).toEqual({ counters: 0, markers: 2 });
    const style =
      'white-space:pre;color:rgb(10, 20, 30);font-family:"Inter", sans-serif;font-size:16px;font-style:normal;font-weight:400;font-variant-numeric:tabular-nums';
    expect(rules).toEqual([
      `[data-pz-marker="0"]{list-style-type:none!important}[data-pz-marker="0"]::before{content:"3. "!important;${style}}`,
      `[data-pz-marker="1"]{list-style-type:none!important}[data-pz-marker="1"]::before{content:"4. "!important;${style}}`,
    ]);
  });

  it('restarts the count at an item’s value and draws a bullet type as its glyph', () => {
    // Arrange
    const valued = item({}, { value: 7 });
    valued.setAttribute('value', '7');
    const ordered = tree(node({}, {}, { tagName: 'OL' }), item(), valued, item());
    const bullets = tree(
      node({}, {}, { tagName: 'UL' }),
      item({ listStyleType: 'disc' }),
    );
    const root = tree(node(), ordered, bullets);

    // Act
    const { rules } = materialize(root);

    // Assert
    expect(rules.map((r) => r.match(/content:("[^"]*")/)?.[1])).toEqual([
      '"1. "',
      '"7. "',
      '"8. "',
      '"• "',
    ]);
  });

  it('leaves an outside marker, a list with no marker or an image marker, and an item with its own ::before', () => {
    // Arrange
    const root = tree(
      node({}, {}, { tagName: 'OL' }),
      item({ listStylePosition: 'outside' }),
      item({ listStyleType: 'none' }),
      item({ listStyleImage: 'url(dot.png)' }),
      node(
        { display: 'list-item', listStylePosition: 'inside', listStyleType: 'decimal' },
        { '::before': { content: '"★"' } },
      ),
    );

    // Act
    const { counts, rules } = materialize(root);

    // Assert
    expect(counts).toEqual({ counters: 0, markers: 0 });
    expect(rules).toEqual([]);
  });
});
