import { afterEach, describe, expect, it, vi } from 'vitest';

// @ts-expect-error — plain .mjs that runs in the browser, no declaration file.
import { materializeMarkers } from '../pen/tiles-from-dom/list-markers.mjs';

/**
 * materializeMarkers runs in the page through `page.evaluate`, so it reads the DOM and
 * `getComputedStyle` as globals. These fakes hand it computed values the way Chrome
 * reports them (`counter-increment: step` reads `step 1`), and pin the literal each
 * counter or inside marker is restated as. Appearance stays the pixels' job: what is
 * pinned here is the arithmetic, and the rule's form in one case per kind, which no
 * screenshot names.
 */
type Computed = Record<string, string>;
type Pseudo = '' | '::before' | '::after' | '::marker';
type Spec = {
  style?: Computed;
  before?: Computed;
  after?: Computed;
  marker?: Computed;
  start?: number;
  children?: FakeElement[];
};
type FakeElement = {
  computed: Record<Pseudo, Computed>;
  attributes: Record<string, string>;
  children: FakeElement[];
  parentElement: FakeElement | null;
  previousElementSibling: FakeElement | null;
  start?: number;
  setAttribute: (name: string, value: string) => void;
  querySelectorAll: (sel: string) => FakeElement[];
};

const ELEMENT: Computed = {
  counterReset: 'none',
  counterIncrement: 'none',
  display: 'block',
  listStylePosition: 'outside',
  listStyleType: 'disc',
  listStyleImage: 'none',
};
const MARKER: Computed = {
  color: 'rgb(1, 2, 3)',
  'font-family': 'Inter',
  'font-size': '16px',
  'font-style': 'normal',
  'font-weight': '400',
  'font-variant-numeric': 'tabular-nums',
};
const MARKER_LOOK =
  'color:rgb(1, 2, 3);font-family:Inter;font-size:16px;font-style:normal;' +
  'font-weight:400;font-variant-numeric:tabular-nums';

const descendants = (el: FakeElement): FakeElement[] =>
  el.children.flatMap((c) => [c, ...descendants(c)]);

function node(spec: Spec = {}): FakeElement {
  const el: FakeElement = {
    computed: {
      '': { ...ELEMENT, ...spec.style },
      '::before': { content: 'none', ...spec.before },
      '::after': { content: 'none', ...spec.after },
      '::marker': { ...MARKER, ...spec.marker },
    },
    attributes: {},
    children: spec.children ?? [],
    parentElement: null,
    previousElementSibling: null,
    start: spec.start,
    setAttribute(name, value) {
      el.attributes[name] = value;
    },
    querySelectorAll: (sel) => (sel === '*' ? descendants(el) : []),
  };
  el.children.forEach((child, i) => {
    child.parentElement = el;
    child.previousElementSibling = el.children[i - 1] ?? null;
  });
  return el;
}

const listItem = (spec: Spec = {}) =>
  node({ ...spec, style: { display: 'list-item', ...spec.style } });
const inside = (spec: Spec = {}) =>
  listItem({ ...spec, style: { listStylePosition: 'inside', ...spec.style } });

/**
 * A computed style that answers only what the fake declares. A property it does not
 * declare throws, so a new read in materializeMarkers fails here instead of passing
 * on an `undefined` Chrome would never return.
 */
function computedStyle(computed: Computed, where: string) {
  const known = (prop: string) => {
    if (!Object.hasOwn(computed, prop))
      throw new Error(`fake ${where} declares no ${prop}`);
    return computed[prop];
  };
  return new Proxy(
    { getPropertyValue: known },
    {
      get: (target, prop) =>
        prop === 'getPropertyValue' ? target[prop] : known(String(prop)),
    },
  );
}

/** Mounts `body` under a root element and runs materializeMarkers over the page. */
function materialize(body: FakeElement) {
  const root = node({ children: [body] });
  const sheet = { tag: '', textContent: '' };
  const appended: unknown[] = [];
  vi.stubGlobal('getComputedStyle', (el: FakeElement, pseudo?: string) =>
    computedStyle(el.computed[(pseudo ?? '') as Pseudo], pseudo || 'element'),
  );
  vi.stubGlobal('document', {
    documentElement: root,
    head: { append: (child: unknown) => appended.push(child) },
    querySelectorAll: (sel: string) => (sel === '*' ? [root, ...descendants(root)] : []),
    createElement: (tag: string) => Object.assign(sheet, { tag }),
  });
  const result = materializeMarkers();
  const rules = sheet.textContent ? sheet.textContent.split('\n') : [];
  return { result, rules, appended };
}

/**
 * What each rule draws: the text of its `::before` or `::after` content. Most cases
 * pin only this; the first counter case and the first marker case pin the whole rule.
 */
const contents = (rules: string[]) =>
  rules.map((rule) => {
    const quoted = /::(?:before|after)\{content:"((?:[^"\\]|\\.)*)"!important/.exec(rule);
    return quoted?.[1] === undefined ? null : cssUnquote(quoted[1]);
  });
/** A CSS string's text: `\a ` is a code point, `\"` the character after the slash. */
const cssUnquote = (body: string) =>
  body.replace(/\\(?:([0-9a-f]{1,6}) ?|(.))/gi, (_, hex?: string, char?: string) =>
    hex === undefined ? (char ?? '') : String.fromCodePoint(parseInt(hex, 16)),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('materializeMarkers on CSS counters', () => {
  it('restates each ::before counter as the number it renders, counted from its reset', () => {
    // Arrange
    const step = () =>
      node({
        style: { counterIncrement: 'step 1' },
        before: { content: '"Step " counter(step) ". "' },
      });
    const steps = node({ style: { counterReset: 'step 0' }, children: [step(), step()] });

    // Act
    const { result, rules } = materialize(steps);

    // Assert
    expect(rules).toEqual([
      '[data-pz-counter-before="0"]::before{content:"Step 1. "!important}',
      '[data-pz-counter-before="1"]::before{content:"Step 2. "!important}',
    ]);
    expect(result).toEqual({ counters: 2, markers: 0 });
  });

  it('tags the element the rule names, so the rule reaches exactly it', () => {
    // Arrange
    const step = node({
      style: { counterIncrement: 'step 1' },
      before: { content: 'counter(step)' },
    });

    // Act
    materialize(node({ style: { counterReset: 'step 0' }, children: [step] }));

    // Assert
    expect(step.attributes).toEqual({ 'data-pz-counter-before': '0' });
  });

  it("starts from the reset's own value and adds each increment's amount", () => {
    // Arrange
    const twice = node({
      style: { counterIncrement: 'n 2' },
      after: { content: 'counter(n)' },
    });
    const section = node({ style: { counterReset: 'n 10' }, children: [twice] });

    // Act
    const { rules } = materialize(section);

    // Assert
    expect(contents(rules)).toEqual(['12']);
  });

  // Chrome serialises a decimal counter without its style: `counter(n)`, never
  // `counter(n, decimal)`.
  it('finds its counter among others the same elements reset and increment', () => {
    // Arrange
    const item = node({
      style: { counterIncrement: 'other 5 n 1' },
      before: { content: 'counter(n)' },
    });
    const list = node({ style: { counterReset: 'other 0 n 0' }, children: [item] });

    // Act
    const { rules } = materialize(list);

    // Assert
    expect(contents(rules)).toEqual(['1']);
  });

  // A known limit (list-markers.mjs header): only decimal is resolved, so another
  // style is still drawn as a decimal number. This case flips when that is fixed.
  it('reads the counter name before a style argument, and draws it as decimal', () => {
    // Arrange
    const item = node({
      style: { counterReset: 'n 0', counterIncrement: 'n 1' },
      before: { content: 'counter(n, upper-roman)' },
    });

    // Act
    const { rules } = materialize(item);

    // Assert
    expect(contents(rules)).toEqual(['1']);
  });

  it('counts from the nearest reset, so a nested list starts again at one', () => {
    // Arrange
    const step = (children: FakeElement[] = []) =>
      node({
        style: { counterIncrement: 's 1' },
        before: { content: 'counter(s)' },
        children,
      });
    const inner = node({ style: { counterReset: 's 0' }, children: [step()] });
    const outer = node({
      style: { counterReset: 's 0' },
      children: [step(), step([inner])],
    });

    // Act
    const { rules } = materialize(outer);

    // Assert
    expect(contents(rules)).toEqual(['1', '2', '1']);
  });

  // Regression: the count once summed every increment under the outer reset, the
  // nested list's included, so the item after a nested list read 5.
  it("keeps a nested list's increments out of the outer items after it", () => {
    // Arrange
    const step = (name: string, children: FakeElement[] = []) =>
      node({
        style: { counterIncrement: `${name} 1` },
        before: { content: `counter(${name})` },
        children,
      });
    const inner = node({
      style: { counterReset: 's 0' },
      children: [step('s'), step('s')],
    });
    const outer = node({
      style: { counterReset: 's 0' },
      children: [step('s'), step('s', [inner]), step('s')],
    });

    // Act
    const { rules } = materialize(outer);

    // Assert
    expect(contents(rules)).toEqual(['1', '2', '1', '2', '3']);
  });

  // Regression: the scope was searched among ancestors only, so a heading that resets
  // the steps after it went unseen and the count ran on across headings.
  it('restarts at a reset on an earlier sibling, as a heading over its steps does', () => {
    // Arrange
    const heading = () => node({ style: { counterReset: 's 0' } });
    const step = () =>
      node({ style: { counterIncrement: 's 1' }, before: { content: 'counter(s)' } });
    const section = node({ children: [heading(), step(), step(), heading(), step()] });

    // Act
    const { rules } = materialize(section);

    // Assert
    expect(contents(rules)).toEqual(['1', '2', '1']);
  });

  it('opens a counter at zero on the first element that increments it', () => {
    // Arrange
    const orphan = node({
      style: { counterIncrement: 'loose 1' },
      before: { content: 'counter(loose)' },
    });

    // Act
    const { rules } = materialize(node({ children: [orphan] }));

    // Assert
    expect(contents(rules)).toEqual(['1']);
  });

  // Regression: Chrome writes `"\A"` as `"\a "`, and a hex escape once read as its
  // letters, so a line break drew as "a ".
  it('reads a hex escape as its character and writes it back as one', () => {
    // Arrange
    const broken = node({
      style: { counterReset: 'n 0', counterIncrement: 'n 1' },
      before: { content: 'counter(n) "\\a " "\\1F600"' },
    });

    // Act
    const { rules } = materialize(broken);

    // Assert
    expect(rules).toEqual([
      '[data-pz-counter-before="0"]::before{content:"1\\a 😀"!important}',
    ]);
    expect(contents(rules)).toEqual(['1\n😀']);
  });

  it('draws a zero for a counter nothing resets or increments, as CSS does', () => {
    // Arrange
    const unset = node({ before: { content: '"#" counter(nothing)' } });

    // Act
    const { rules } = materialize(unset);

    // Assert
    expect(contents(rules)).toEqual(['#0']);
  });

  it.each([
    ['a surrogate', '\\d800 '],
    ['a code point past U+10FFFF', '\\110000 '],
  ])('reads %s as the replacement character', (_, escape) => {
    // Arrange
    const odd = node({
      style: { counterReset: 'n 0' },
      before: { content: `counter(n) "${escape}"` },
    });

    // Act
    const { rules } = materialize(odd);

    // Assert
    expect(contents(rules)).toEqual(['0\ufffd']);
  });

  it('reads an escape of no character as the replacement character', () => {
    // Arrange
    const nul = node({
      style: { counterReset: 'n 0' },
      before: { content: 'counter(n) "\\0 "' },
    });

    // Act
    const { rules } = materialize(nul);

    // Assert
    expect(contents(rules)).toEqual(['0\ufffd']);
  });

  it('unescapes a quoted part and re-quotes the whole as one CSS string', () => {
    // Arrange
    const quoted = node({
      style: { counterReset: 'q 0', counterIncrement: 'q 1' },
      before: { content: '"\\"" counter(q) "\\""' },
    });

    // Act
    const { rules } = materialize(quoted);

    // Assert
    expect(contents(rules)).toEqual(['"1"']);
  });

  it('leaves generated content that uses no counter alone', () => {
    // Arrange
    const literal = node({ before: { content: '"→ "' }, after: { content: 'none' } });

    // Act
    const { result, rules } = materialize(literal);

    // Assert
    expect(rules).toEqual([]);
    expect(result).toEqual({ counters: 0, markers: 0 });
    expect(literal.attributes).toEqual({});
  });
});

describe('materializeMarkers on inside list markers', () => {
  it("turns an inside decimal marker into a ::before carrying its number and the marker's look", () => {
    // Arrange
    const ol = node({
      children: [inside({ style: { listStyleType: 'decimal' } })],
    });

    // Act
    const { result, rules } = materialize(ol);

    // Assert
    expect(rules).toEqual([
      '[data-pz-marker="0"]{list-style-type:none!important}' +
        `[data-pz-marker="0"]::before{content:"1. "!important;white-space:pre;${MARKER_LOOK}}`,
    ]);
    expect(result).toEqual({ counters: 0, markers: 1 });
  });

  // Regression: `start || 1` read a list starting at 0 as starting at 1.
  it('numbers a list that starts at zero from zero', () => {
    // Arrange
    const ol = node({
      start: 0,
      children: [inside({ style: { listStyleType: 'decimal' } })],
    });

    // Act
    const { rules } = materialize(ol);

    // Assert
    expect(contents(rules)).toEqual(['0. ']);
  });

  it("numbers an item from its list's start, counting only the list's items", () => {
    // Arrange
    const decimal = () => inside({ style: { listStyleType: 'decimal' } });
    const third = decimal();
    const ol = node({ start: 4, children: [decimal(), node(), third] });

    // Act
    const { rules } = materialize(ol);

    // Assert
    expect(contents(rules)).toEqual(['4. ', '5. ']);
    expect(third.attributes).toEqual({ 'data-pz-marker': '1' });
  });

  it.each([
    ['disc', '• '],
    ['circle', '◦ '],
    ['square', '▪ '],
    ['disclosure-closed', '▸ '],
    ['disclosure-open', '▾ '],
  ])('draws a %s marker as its glyph, never a number', (type, glyph) => {
    // Arrange
    const ul = node({ children: [inside({ style: { listStyleType: type } })] });

    // Act
    const { rules } = materialize(ul);

    // Assert
    expect(contents(rules)).toEqual([glyph]);
  });

  it.each([
    ['an outside marker', () => listItem()],
    ['a marker turned off', () => inside({ style: { listStyleType: 'none' } })],
    ['an image marker', () => inside({ style: { listStyleImage: 'url("dot.svg")' } })],
    [
      'an item that is not a list item',
      () => node({ style: { listStylePosition: 'inside' } }),
    ],
    [
      'an item whose ::before already draws',
      () => inside({ before: { content: '"x"' } }),
    ],
  ])('leaves %s alone', (_, make) => {
    // Arrange
    const item = make();
    const list = node({ children: [item] });

    // Act
    const { result } = materialize(list);

    // Assert
    expect(result).toEqual({ counters: 0, markers: 0 });
    expect(item.attributes).toEqual({});
  });

  it('still restates a marker whose ::before content is normal', () => {
    // Arrange
    const item = inside({ before: { content: 'normal' } });

    // Act
    const { result } = materialize(node({ children: [item] }));

    // Assert
    expect(result).toEqual({ counters: 0, markers: 1 });
  });
});

describe('materializeMarkers on the page', () => {
  it('numbers rules across both kinds and appends them as one <style> in the head', () => {
    // Arrange
    const counted = node({
      style: { counterReset: 'c 0', counterIncrement: 'c 1' },
      before: { content: 'counter(c)' },
    });
    const bullet = inside();

    // Act
    const { result, rules, appended } = materialize(
      node({ children: [counted, bullet] }),
    );

    // Assert
    expect(rules[0]).toMatch(/^\[data-pz-counter-before="0"\]/);
    expect(rules[1]).toMatch(/^\[data-pz-marker="1"\]/);
    expect(appended).toEqual([{ tag: 'style', textContent: rules.join('\n') }]);
    expect(result).toEqual({ counters: 1, markers: 1 });
  });
});
