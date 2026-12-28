import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Playwright sends the browser `String(extractPage)` alone. These read that string in a
 * plain Node process, because vitest rewrites the imports inside the functions it loads,
 * and run it in an empty context, where a part left behind is a ReferenceError.
 */
const PEN = resolve(__dirname, '../pen/tiles-from-dom');

/** Runs `body` as an ES module beside the converter's and returns what it printed. */
const inNode = (body: string) =>
  JSON.parse(
    execFileSync(process.execPath, ['--input-type=module', '-e', body], {
      cwd: PEN,
      encoding: 'utf8',
    }),
  );

/** A page of one 10 × 10 box holding an <svg> circle, a select and a hatch. */
const PAGE = `
  class SVGElement {}
  const css = (over) => ({
    display: 'block', visibility: 'visible', opacity: '1', overflowX: 'visible',
    overflowY: 'visible', clipPath: 'none', backgroundColor: 'rgb(1, 2, 3)',
    backgroundImage: 'none', borderTopLeftRadius: '0px', borderTopStyle: 'none',
    borderRightStyle: 'none', borderBottomStyle: 'none', borderLeftStyle: 'none',
    borderLeftWidth: '0px', paddingLeft: '0px', color: 'rgb(4, 5, 6)',
    fontFamily: 'Inter', fontSize: '10px', fontWeight: '400', fontStyle: 'normal',
    letterSpacing: 'normal', textTransform: 'none', fill: 'rgb(7, 8, 9)',
    fillOpacity: '1', stroke: 'none', strokeWidth: '0', borderRightWidth: '0px',
    paddingRight: '0px', textAlign: 'start', textOverflow: 'clip',
    textDecorationLine: 'none', fontVariantNumeric: 'normal', boxShadow: 'none',
    outlineStyle: 'none', outlineWidth: '0px', ...over,
  });
  const box = { left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 };
  const el = (tagName, over, extra) => ({
    nodeType: 1, tagName, css: css(over), childNodes: [], parentElement: null,
    querySelectorAll: () => [], getBoundingClientRect: () => box, ...extra,
  });
  const val = (value) => ({ baseVal: { value } });
  const circle = Object.assign(new SVGElement(), el('circle', {}, {
    closest: () => null, cx: val(5), cy: val(5), r: val(2),
    getScreenCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  }));
  const svg = Object.assign(new SVGElement(), el('svg', {}, {
    querySelectorAll: () => [circle],
  }));
  const hatch = 'repeating-linear-gradient(45deg, rgb(1, 1, 1) 0%, rgb(1, 1, 1) 50%, rgb(2, 2, 2) 50%, rgb(2, 2, 2) 100%)';
  const root = el('DIV', {}, { childNodes: [
    svg,
    el('SELECT', {}, { options: [{ text: 'All' }], selectedIndex: 0 }),
    el('DIV', { backgroundImage: hatch }),
    { nodeType: 3, data: 'a' },
  ] });
  const getComputedStyle = (node) => node.css;
  const window = { scrollX: 0, scrollY: 0 };
  const document = {
    documentElement: {}, querySelector: () => root, head: { append() {} },
    createElement: () => ({ getContext: () => ({
      measureText: (s) => ({
        width: s.length * 5, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2,
      }),
    }) }),
    createRange: () => ({ setStart() {}, setEnd() {}, getClientRects: () => [box] }),
  };
`;

describe('makeSelfContained', () => {
  it('sends extractPage with every part it needs to draw a page', () => {
    // Arrange
    const body = `
      import { runInNewContext } from 'node:vm';
      import { extractPage } from './extract-page.mjs';
      const run = ${JSON.stringify(PAGE)} + '(' + String(extractPage) + ')({ fullPage: false, target: "x" })';
      console.log(JSON.stringify(runInNewContext(run)));`;

    // Act
    const { ops, size } = inNode(body);

    // Assert
    expect(ops.map((op: { t: string }) => op.t).join(' ')).toBe('r e r t ps r r p t');
    expect(size).toEqual([10, 10]);
  });

  it('leaves the function itself as it was when called in Node', () => {
    // Arrange
    const body = `
      import { makeSelfContained } from './self-contained.mjs';
      function twice(n) { return n * 2; }
      function total(a, b) { return twice(a) + b; }
      const before = total;
      makeSelfContained(total, [twice]);
      const sent = new Function('return (' + String(total) + ')')();
      console.log(JSON.stringify([total === before, total.name, total(2, 1), sent(2, 1)]));`;

    // Act
    const result = inNode(body);

    // Assert
    expect(result).toEqual([true, 'total', 5, 5]);
  });

  it('cannot run in the browser when a part is left out of the list', () => {
    // Arrange
    const body = `
      import { makeSelfContained } from './self-contained.mjs';
      function twice(n) { return n * 2; }
      function total(a) { return twice(a); }
      makeSelfContained(total, []);
      let message = '';
      try { new Function('return (' + String(total) + ')')()(2); } catch (e) { message = e.message; }
      console.log(JSON.stringify(message));`;

    // Act
    const message = inNode(body);

    // Assert
    expect(message).toBe('twice is not defined');
  });
});
