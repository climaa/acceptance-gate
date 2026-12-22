import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import { describe, expect, it } from 'vitest';

import { LEDGER } from '../policy.mjs';
import {
  axOf,
  buildLedger,
  classify,
  declarationsOf,
  labelOf,
  ledgerExpression,
  ledgerFile,
  nearestStep,
  pairKey,
  pairLedgers,
  serializeLedger,
  serializeLedgerReport,
  themeDrift,
  winningDeclaration,
} from '../ledger.mjs';

/** A synthetic scale, shaped like the one a capture reads off the live root: steps are
 *  never parsed from tokens.css here, so no test below can pin how CSS looks. It has the
 *  real scale's holes on purpose — there is no 7, 9, 11 or 14. */
const SCALE = Object.freeze({
  '--space-1': 4,
  '--space-2': 8,
  '--space-3': 12,
  '--space-4': 16,
  '--space-5': 20,
  '--space-6': 24,
  '--space-8': 32,
  '--space-10': 40,
  '--space-12': 48,
  '--space-16': 64,
});

/** One measured property, defaulting to an author rule on an unremarkable element.
 *  @param {Partial<import('../ledger.mjs').Measured>} overrides */
const measured = (overrides) => ({
  px: 16,
  authored: null,
  origin: 'regular',
  anchor: 'ds-card',
  property: 'padding-top',
  ...overrides,
});

/** A recorded `CSS.getMatchedStylesForNode` payload, trimmed to the padding and gap
 *  declarations. Captured from the Dialog story in the spike, not hand-written: the
 *  shapes Chromium really returns are the point of these two. */
const recorded = (name) =>
  JSON.parse(
    readFileSync(new URL(`./fixtures/cdp/${name}.json`, import.meta.url), 'utf8'),
  );

/** A payload with one author rule carrying `declarations`, for the cascade cases no
 *  recorded node happens to show. */
const ruleWith = (declarations, origin = 'regular') => ({
  rule: { origin, selectorList: { text: '.x' }, style: { cssProperties: declarations } },
});

const payload = ({ rules = [], inline = [] } = {}) => ({
  inlineStyle: { cssProperties: inline },
  matchedCSSRules: rules,
});

describe('nearestStep', () => {
  it('names the step a value sits closest to', () => {
    // Act
    const step = nearestStep(17, SCALE);

    // Assert
    expect(step).toBe('--space-4');
  });

  it('breaks a tie towards the lower step', () => {
    // Act
    const step = nearestStep(18, SCALE);

    // Assert
    expect(step).toBe('--space-4');
  });

  it('never names a step the scale does not have', () => {
    // Act
    const step = nearestStep(28, SCALE);

    // Assert
    expect(step).toBe('--space-6');
  });

  it('names the top step for a value above the whole scale', () => {
    // Act
    const step = nearestStep(80, SCALE);

    // Assert
    expect(step).toBe('--space-16');
  });

  it('breaks a tie towards the upper step when the policy asks for that', () => {
    // Act
    const step = nearestStep(18, SCALE, 'upper');

    // Assert
    expect(step).toBe('--space-5');
  });

  it('has nothing to name against an empty scale', () => {
    // Act
    const step = nearestStep(16, {});

    // Assert
    expect(step).toBeNull();
  });
});

describe('classify', () => {
  it('reads a value authored through a scale step as that design token', () => {
    // Act
    const reading = classify(measured({ px: 16, authored: 'var(--space-4)' }), SCALE);

    // Assert
    expect(reading).toEqual({ classification: 'token', token: '--space-4' });
  });

  it('reads a literal that equals a step as raw-on-scale', () => {
    // Act
    const reading = classify(measured({ px: 16, authored: '16px' }), SCALE);

    // Assert
    expect(reading).toEqual({ classification: 'raw-on-scale', token: '--space-4' });
  });

  it('does not credit a var() of a different step', () => {
    // Act
    const reading = classify(measured({ px: 16, authored: 'var(--space-3)' }), SCALE);

    // Assert
    expect(reading.classification).toBe('raw-on-scale');
  });

  it('reads a value between steps as off-scale, naming the nearest', () => {
    // Act
    const reading = classify(measured({ px: 17, authored: '17px' }), SCALE);

    // Assert
    expect(reading).toEqual({ classification: 'off-scale', token: '--space-4' });
  });

  it('holds a sub-pixel value off the scale: a pixel differ does not round one away', () => {
    // Act
    const reading = classify(measured({ px: 16.5, authored: '16.5px' }), SCALE);

    // Assert
    expect(reading).toEqual({ classification: 'off-scale', token: '--space-4' });
  });

  it('names a value at the precision the ledger writes it, so 15.9999999 is 16', () => {
    // Act
    const reading = classify(
      measured({ px: 15.9999999, authored: 'var(--space-4)' }),
      SCALE,
    );

    // Assert
    expect(reading).toEqual({ classification: 'token', token: '--space-4' });
  });

  it('never calls off-scale a value the ledger will write as on it', () => {
    // Act
    const reading = classify(measured({ px: 16.004, authored: 'var(--space-4)' }), SCALE);

    // Assert
    expect(reading.classification).toBe('token');
  });

  it('still holds off the scale a value that rounds to a different number', () => {
    // Act
    const reading = classify(measured({ px: 16.006, authored: '16.006px' }), SCALE);

    // Assert
    expect(reading).toEqual({ classification: 'off-scale', token: '--space-4' });
  });

  it.each([
    [18, '--space-4'],
    [80, '--space-16'],
    [28, '--space-6'],
  ])('names %spx off the scale against %s', (px, nearest) => {
    // Act
    const reading = classify(measured({ px, authored: `${px}px` }), SCALE);

    // Assert
    expect(reading).toEqual({ classification: 'off-scale', token: nearest });
  });

  it('reads zero as no spacing, not as a value off the scale', () => {
    // Act
    const reading = classify(measured({ px: 0, authored: '0' }), SCALE);

    // Assert
    expect(reading).toEqual({ classification: 'none', token: null });
  });

  it('reads a gap that computes to `normal` as no spacing, not as a value off the scale', () => {
    // Act
    // Chromium computes `row-gap`/`column-gap` as `normal` on every element that sets
    // no gap, so the collector's number for most elements is `parseFloat('normal')`.
    const reading = classify(measured({ px: Number.NaN, authored: null }), SCALE);

    // Assert
    expect(reading).toEqual({ classification: 'none', token: null });
  });

  it.each([['0.35em'], ['2%'], ['1ch'], ['1vw'], ['1vh'], ['calc(100% - 1rem)']])(
    'exempts a value written in a relative unit (%s)',
    (authored) => {
      // Act
      const reading = classify(measured({ px: 4.9, authored }), SCALE);

      // Assert
      expect(reading).toEqual({
        classification: 'exempt',
        token: null,
        reason: 'relative unit',
      });
    },
  );

  it('does not read a unit inside a custom property’s name as a relative value', () => {
    // Act
    const reading = classify(measured({ px: 16, authored: 'var(--space-2em)' }), SCALE);

    // Assert
    expect(reading.classification).not.toBe('exempt');
  });

  it('does not read rem as a relative unit: it is the scale’s own unit', () => {
    // Act
    const reading = classify(measured({ px: 16, authored: '1rem' }), SCALE);

    // Assert
    expect(reading.classification).toBe('raw-on-scale');
  });

  it('exempts an allowlisted half-step with the reason the policy gives', () => {
    // Act
    const reading = classify(
      measured({ px: 2, authored: '0.125rem', anchor: 'ds-badge' }),
      SCALE,
    );

    // Assert
    expect(reading).toEqual({
      classification: 'exempt',
      token: null,
      reason: 'pill half-step',
    });
  });

  it('holds the same half-step off the scale on an element the allowlist does not name', () => {
    // Act
    const reading = classify(
      measured({ px: 2, authored: '0.125rem', anchor: 'ds-card' }),
      SCALE,
    );

    // Assert
    expect(reading).toEqual({ classification: 'off-scale', token: '--space-1' });
  });

  it('holds an allowlisted anchor to the properties its entry names', () => {
    // Act
    const reading = classify(
      measured({
        px: 2,
        authored: '0.125rem',
        anchor: 'ds-badge',
        property: 'padding-left',
      }),
      SCALE,
    );

    // Assert
    expect(reading.classification).toBe('off-scale');
  });

  it('classifies a browser default by its value: 6px is off the scale', () => {
    // Act
    const reading = classify(
      measured({ px: 6, authored: '6px', origin: 'user-agent' }),
      SCALE,
    );

    // Assert
    expect(reading).toEqual({ classification: 'off-scale', token: '--space-1' });
  });

  it('classifies a browser default by its value: 8px is on it, though no token set it', () => {
    // Act
    const reading = classify(
      measured({ px: 8, authored: '8px', origin: 'user-agent' }),
      SCALE,
    );

    // Assert
    expect(reading).toEqual({ classification: 'raw-on-scale', token: '--space-2' });
  });

  it('never credits a token when the authored text is unknown', () => {
    // Act
    const reading = classify(
      measured({ px: 16, authored: null, origin: 'unknown' }),
      SCALE,
    );

    // Assert
    expect(reading).toEqual({ classification: 'raw-on-scale', token: '--space-4' });
  });

  it('reads the exemptions from the policy it is handed, not a copy of its own', () => {
    // Arrange
    const policy = { ...LEDGER, exempt: [] };

    // Act
    const reading = classify(
      measured({ px: 2, authored: '0.125rem', anchor: 'ds-badge' }),
      SCALE,
      policy,
    );

    // Assert
    expect(reading.classification).toBe('off-scale');
  });
});

describe('winningDeclaration', () => {
  it('reads a design-system padding off its shorthand, past the empty var() longhands', () => {
    // Arrange
    const matched = recorded('button-design-system');

    // Act
    const top = winningDeclaration(matched, 'padding-top');
    const right = winningDeclaration(matched, 'padding-right');

    // Assert
    expect(top).toEqual({ text: 'var(--space-2)', origin: 'regular' });
    expect(right).toEqual({ text: 'var(--space-4)', origin: 'regular' });
  });

  it('reads both gaps off a one-value gap shorthand', () => {
    // Arrange
    const matched = recorded('button-design-system');

    // Act
    const rowGap = winningDeclaration(matched, 'row-gap');
    const columnGap = winningDeclaration(matched, 'column-gap');

    // Assert
    expect(rowGap).toEqual({ text: 'var(--space-2)', origin: 'regular' });
    expect(columnGap).toEqual({ text: 'var(--space-2)', origin: 'regular' });
  });

  it('reads a browser default off the logical longhands the user-agent sheet sets', () => {
    // Arrange
    const matched = recorded('button-browser-default');

    // Act
    const top = winningDeclaration(matched, 'padding-top');
    const left = winningDeclaration(matched, 'padding-left');
    const right = winningDeclaration(matched, 'padding-right');

    // Assert
    expect(top).toEqual({ text: '1px', origin: 'user-agent' });
    expect(left).toEqual({ text: '6px', origin: 'user-agent' });
    expect(right).toEqual({ text: '6px', origin: 'user-agent' });
  });

  it('reads a one-value padding-inline for both inline sides', () => {
    // Arrange
    const matched = payload({
      rules: [ruleWith([{ name: 'padding-inline', value: '6px' }], 'user-agent')],
    });

    // Act
    const left = winningDeclaration(matched, 'padding-left');
    const right = winningDeclaration(matched, 'padding-right');

    // Assert
    expect(left).toEqual({ text: '6px', origin: 'user-agent' });
    expect(right).toEqual({ text: '6px', origin: 'user-agent' });
  });

  it('reads a padding-inline shorthand for both inline sides', () => {
    // Arrange
    const matched = payload({
      rules: [ruleWith([{ name: 'padding-inline', value: '6px 10px' }], 'user-agent')],
    });

    // Act
    const left = winningDeclaration(matched, 'padding-left');
    const right = winningDeclaration(matched, 'padding-right');

    // Assert
    expect(left).toEqual({ text: '6px', origin: 'user-agent' });
    expect(right).toEqual({ text: '10px', origin: 'user-agent' });
  });

  it('lets an inline style beat a rule', () => {
    // Arrange
    const matched = payload({
      rules: [ruleWith([{ name: 'gap', value: 'var(--space-2)' }])],
      inline: [{ name: 'gap', value: 'var(--space-3)' }],
    });

    // Act
    const result = winningDeclaration(matched, 'column-gap');

    // Assert
    expect(result).toEqual({ text: 'var(--space-3)', origin: 'inline' });
  });

  it('lets a later rule beat an earlier one', () => {
    // Arrange
    const matched = payload({
      rules: [
        ruleWith([{ name: 'padding', value: 'var(--space-2)' }]),
        ruleWith([{ name: 'padding-top', value: 'var(--space-6)' }]),
      ],
    });

    // Act
    const result = winningDeclaration(matched, 'padding-top');

    // Assert
    expect(result).toEqual({ text: 'var(--space-6)', origin: 'regular' });
  });

  it('lets a later declaration in the same rule beat an earlier one', () => {
    // Arrange
    const matched = payload({
      rules: [
        ruleWith([
          { name: 'padding', value: 'var(--space-2)' },
          { name: 'padding-left', value: 'var(--space-5)' },
        ]),
      ],
    });

    // Act
    const result = winningDeclaration(matched, 'padding-left');

    // Assert
    expect(result).toEqual({ text: 'var(--space-5)', origin: 'regular' });
  });

  it('lets !important beat an inline style', () => {
    // Arrange
    const matched = payload({
      rules: [ruleWith([{ name: 'padding-top', value: '9px', important: true }])],
      inline: [{ name: 'padding-top', value: 'var(--space-1)' }],
    });

    // Act
    const result = winningDeclaration(matched, 'padding-top');

    // Assert
    expect(result).toEqual({ text: '9px', origin: 'regular' });
  });

  it('expands a three-value padding by the box rules', () => {
    // Arrange
    const matched = payload({
      rules: [
        ruleWith([
          { name: 'padding', value: 'var(--space-4) var(--space-6) var(--space-8)' },
        ]),
      ],
    });

    // Act
    const sides = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'].map(
      (property) => winningDeclaration(matched, property).text,
    );

    // Assert
    expect(sides).toEqual([
      'var(--space-4)',
      'var(--space-6)',
      'var(--space-8)',
      'var(--space-6)',
    ]);
  });

  it('expands a one-value padding to every side', () => {
    // Arrange
    const matched = payload({
      rules: [ruleWith([{ name: 'padding', value: 'var(--space-8)' }])],
    });

    // Act
    const sides = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'].map(
      (property) => winningDeclaration(matched, property).text,
    );

    // Assert
    expect(sides).toEqual(Array(4).fill('var(--space-8)'));
  });

  it('keeps a parenthesised part whole when splitting a shorthand', () => {
    // Arrange
    const matched = payload({
      rules: [ruleWith([{ name: 'padding', value: 'calc(1px + 2px) var(--space-2)' }])],
    });

    // Act
    const result = winningDeclaration(matched, 'padding-top');

    // Assert
    expect(result.text).toBe('calc(1px + 2px)');
  });

  it('knows no source for a name it does not measure, even one every object inherits', () => {
    // Arrange
    const matched = payload({ rules: [ruleWith([{ name: 'padding', value: '1px' }])] });

    // Act
    const result = winningDeclaration(matched, 'toString');

    // Assert
    expect(result).toEqual({ text: null, origin: 'unknown' });
  });

  it('reports no source, never a guess, when nothing set the property', () => {
    // Arrange
    const matched = payload();

    // Act
    const result = winningDeclaration(matched, 'padding-top');

    // Assert
    expect(result).toEqual({ text: null, origin: 'unknown' });
  });
});

/** Every object in `value`, rebuilt with its keys in reverse insertion order. A
 *  serializer that read its input's key order would answer differently for this. */
const reversedKeys = (value) => {
  if (Array.isArray(value)) return value.map(reversedKeys);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, inner]) => [key, reversedKeys(inner)]),
  );
};

describe('serializeLedger', () => {
  /** @returns {import('../ledger.mjs').Ledger} */
  const ledger = () => ({
    schema: 1,
    key: 'organisms__desktop__dark__organisms-dialog--open',
    origin: 'document',
    scale: { '--space-2': 8, '--space-1': 4 },
    elements: [
      {
        path: 'ds-dialog/ds-btn:2',
        label: 'button "Keep it open"',
        rect: [280.27419, 462.906, 106.1904, 30],
        readings: [
          {
            property: 'padding-right',
            px: 6,
            authored: '6px',
            origin: 'user-agent',
            token: '--space-1',
            classification: 'off-scale',
          },
          {
            property: 'padding-top',
            px: 1,
            authored: '1px',
            origin: 'user-agent',
            token: '--space-1',
            classification: 'off-scale',
          },
        ],
      },
    ],
  });

  it('writes the same bytes for the same ledger', () => {
    // Arrange
    const first = serializeLedger(ledger());

    // Act
    const second = serializeLedger(ledger());

    // Assert
    expect(second).toBe(first);
  });

  it('writes the same bytes whatever order the keys arrived in', () => {
    // Arrange
    const ordered = serializeLedger(ledger());

    // Act
    const shuffled = serializeLedger(reversedKeys(ledger()));

    // Assert
    expect(shuffled).toBe(ordered);
  });

  it('rounds every number to the policy’s decimals', () => {
    // Act
    const text = serializeLedger(ledger());

    // Assert
    expect(JSON.parse(text).elements[0].rect).toEqual([280.27, 462.91, 106.19, 30]);
  });

  it('orders scale steps by value and readings by the policy’s property order', () => {
    // Act
    const parsed = JSON.parse(serializeLedger(ledger()));

    // Assert
    expect(Object.keys(parsed.scale)).toEqual(['--space-1', '--space-2']);
    expect(parsed.elements[0].readings.map((reading) => reading.property)).toEqual([
      'padding-top',
      'padding-right',
    ]);
  });

  it('ends in a newline', () => {
    // Act
    const text = serializeLedger(ledger());

    // Assert
    expect(text.endsWith('}\n')).toBe(true);
  });

  it('never writes a node id, a stylesheet id, an address or a time', () => {
    // Arrange
    const noisy = ledger();
    Object.assign(noisy.elements[0], {
      nodeId: 42,
      styleSheetId: 'style-sheet-7-1',
      sourceURL: 'http://127.0.0.1:6006/assets/iframe.css',
      capturedAt: '2026-10-14T09:00:00.000Z',
    });

    // Act
    const text = serializeLedger(noisy);

    // Assert
    expect(text).not.toMatch(/nodeId|styleSheetId|http|\d{4}-\d{2}-\d{2}T/);
  });

  it('keeps an exemption’s reason beside its classification', () => {
    // Arrange
    const exempt = ledger();
    exempt.elements[0].readings[0] = {
      property: 'padding-right',
      px: 2,
      authored: '0.125rem',
      origin: 'regular',
      token: null,
      classification: 'exempt',
      reason: 'pill half-step',
    };

    // Act
    const parsed = JSON.parse(serializeLedger(exempt));

    // Assert
    expect(parsed.elements[0].readings[1]).toMatchObject({
      classification: 'exempt',
      reason: 'pill half-step',
    });
  });
});

/* ---- The in-page walk ------------------------------------------------------ */

/** The scale a fake root carries, as px. */
const ROOT_VARS = Object.freeze({ '--space-2': 8, '--space-4': 16, '--other': 3 });

/** A fake element: just what the walk reads off a real one.
 *  @param {string} tag
 *  @param {{ id?: string, classes?: string[], attrs?: Record<string, string>,
 *    box?: number[], display?: string, visibility?: string,
 *    computed?: Record<string, string>, inline?: Record<string, string> }} [options]
 *  @param {object[]} [children] */
const node = (tag, options = {}, children = []) => {
  const {
    id = '',
    classes = [],
    attrs = {},
    box = [0, 0, 100, 20],
    display = 'block',
    visibility = 'visible',
    computed = {},
    inline = {},
  } = options;
  const element = {
    tagName: tag.toUpperCase(),
    id,
    classList: classes,
    attributes: { ...attrs },
    children,
    parentElement: null,
    display,
    visibility,
    computed,
    style: { getPropertyValue: (name) => inline[name] ?? '' },
    getAttribute: (name) => element.attributes[name] ?? null,
    hasAttribute: (name) => name in element.attributes,
    setAttribute: (name, value) => {
      element.attributes[name] = value;
    },
    getBoundingClientRect: () => ({
      x: box[0],
      y: box[1],
      width: box[2],
      height: box[3],
    }),
    querySelectorAll: () => descendantsOf(element),
  };
  for (const child of children) child.parentElement = element;
  return element;
};

/** @param {any} element @returns {any[]} Document order, the element itself excluded. */
const descendantsOf = (element) =>
  element.children.flatMap((child) => [child, ...descendantsOf(child)]);

/** The globals a page gives the walk: a document, `getComputedStyle` and the scroll.
 *  @param {any} body */
const pageWith = (body) => {
  const documentElement = { tagName: 'HTML' };
  body.parentElement = documentElement;
  const names = Object.keys(ROOT_VARS);
  const rootStyle = Object.assign([...names], { getPropertyValue: () => '' });

  return {
    document: {
      documentElement,
      body: Object.assign(body, { appendChild: () => {} }),
      querySelector: (selector) =>
        descendantsOf(body).find((element) => `#${element.id}` === selector) ?? null,
      createElement: () => ({ isProbe: true, style: {}, remove: () => {} }),
    },
    getComputedStyle: (element) => {
      if (element === documentElement) return rootStyle;
      if (element.isProbe) {
        const name = /var\((.+)\)/.exec(element.style.width)?.[1] ?? '';
        return { width: `${ROOT_VARS[name] ?? 0}px` };
      }
      return {
        display: element.display,
        visibility: element.visibility,
        getPropertyValue: (name) => element.computed[name] ?? '0px',
      };
    },
    scrollX: 0,
    scrollY: 0,
  };
};

/** Run the walk the way a capture does, over `body`. */
const walk = (body, { fullPage = false } = {}) =>
  inPage(
    ledgerExpression({
      target: '#storybook-root',
      fullPage,
      properties: [...LEDGER.properties],
      scalePrefix: LEDGER.scalePrefix,
    }),
    pageWith(body),
  );

/** @param {string} expression @param {object} globals */
const inPage = (expression, globals) =>
  vm.runInContext(expression, vm.createContext(globals));

const PADDED = { 'padding-top': '8px', 'padding-bottom': '8px' };

describe('LEDGER_EXPRESSION', () => {
  it('measures what a story with visible content renders: never an empty walk', () => {
    // Arrange
    const body = node('body', {}, [
      node('div', { id: 'storybook-root', box: [10, 10, 200, 40] }, [
        node('button', { box: [20, 15, 80, 30], computed: PADDED }),
      ]),
    ]);

    // Act
    const { elements } = walk(body);

    // Assert
    expect(elements.length).toBeGreaterThanOrEqual(1);
  });

  it('reads the scale off the live root, every custom property with the prefix', () => {
    // Arrange
    const body = node('body', {}, [node('div', { id: 'storybook-root' })]);

    // Act
    const { scale } = walk(body);

    // Assert
    expect(scale).toEqual({ '--space-2': 8, '--space-4': 16 });
  });

  it('skips boxes that are not drawn: display none, hidden, or with no area', () => {
    // Arrange
    const body = node('body', {}, [
      node('div', { id: 'storybook-root' }, [
        node('button', { display: 'none', computed: PADDED }),
        node('button', { visibility: 'hidden', computed: PADDED }),
        node('button', { box: [0, 0, 0, 20], computed: PADDED }),
        node('button', { attrs: { 'aria-label': 'drawn' }, computed: PADDED }),
      ]),
    ]);

    // Act
    const { elements } = walk(body);

    // Assert
    expect(elements).toHaveLength(1);
  });

  it('walks the body for a full-page story, where a dialog portals itself', () => {
    // Arrange
    const body = node('body', { classes: ['sb-show-main'] }, [
      node('div', { id: 'storybook-root' }),
      node('div', {
        classes: ['ds-dialog'],
        attrs: { role: 'dialog' },
        computed: PADDED,
      }),
    ]);

    // Act
    const { elements } = walk(body, { fullPage: true });

    // Assert
    expect(elements.map((element) => element.path)).toEqual(['ds-dialog']);
  });

  it('skips Storybook’s own chrome, but not the story under a body that carries sb-show-main', () => {
    // Arrange
    const body = node('body', { classes: ['sb-show-main'] }, [
      node('div', { classes: ['sb-wrapper'] }, [node('button', { computed: PADDED })]),
      node('div', { id: 'storybook-docs' }, [node('button', { computed: PADDED })]),
      node('div', { id: 'storybook-root' }, [
        node('button', { classes: ['ds-btn'], computed: PADDED }),
      ]),
    ]);

    // Act
    const { elements } = walk(body, { fullPage: true });

    // Assert
    expect(elements.map((element) => element.path)).toEqual(['ds-btn']);
  });

  it('names a path by its anchors, skipping the wrappers between them', () => {
    // Arrange
    const body = node('body', {}, [
      node('div', { id: 'storybook-root' }, [
        node('div', { classes: ['ds-dialog'] }, [
          node('div', {}, [node('button', { classes: ['ds-btn'], computed: PADDED })]),
        ]),
      ]),
    ]);

    // Act
    const { elements } = walk(body);

    // Assert
    expect(elements.map((element) => element.path)).toEqual([
      'ds-dialog',
      'ds-dialog/ds-btn',
    ]);
  });

  it('numbers siblings that would otherwise share a path', () => {
    // Arrange
    const body = node('body', {}, [
      node('div', { id: 'storybook-root' }, [
        node('button', { classes: ['ds-btn'], computed: PADDED }),
        node('button', { classes: ['ds-btn'], computed: PADDED }),
      ]),
    ]);

    // Act
    const { elements } = walk(body);

    // Assert
    expect(elements.map((element) => element.path)).toEqual(['ds-btn:1', 'ds-btn:2']);
  });

  it('reads the gap Stack writes inline, as the text it wrote', () => {
    // Arrange
    const body = node('body', {}, [
      node('div', { id: 'storybook-root' }, [
        node('div', {
          classes: ['ds-stack'],
          computed: { 'row-gap': '8px', 'column-gap': '8px' },
          inline: { gap: 'var(--space-2)' },
        }),
      ]),
    ]);

    // Act
    const [stack] = walk(body).elements;
    const inline = Object.fromEntries(
      LEDGER.properties.map((property, index) => [property, stack.inline[index]]),
    );

    // Assert
    expect(inline).toMatchObject({
      'row-gap': 'var(--space-2)',
      'column-gap': 'var(--space-2)',
    });
  });

  it('leaves a many-valued inline shorthand to the cascade rather than guess its slot', () => {
    // Arrange
    const body = node('body', {}, [
      node('div', { id: 'storybook-root' }, [
        node('div', {
          classes: ['ds-card'],
          computed: PADDED,
          inline: { padding: 'var(--space-2) var(--space-4)' },
        }),
      ]),
    ]);

    // Act
    const [card] = walk(body).elements;

    // Assert
    expect(card.inline.every((text) => text === null)).toBe(true);
  });

  it('measures an unset gap as no spacing, not as a number it is not', () => {
    // Arrange
    const body = node('body', {}, [
      node('div', { id: 'storybook-root' }, [
        node('button', {
          computed: { ...PADDED, 'row-gap': 'normal', 'column-gap': 'normal' },
        }),
      ]),
    ]);

    // Act
    const [button] = walk(body).elements;

    // Assert
    expect(button.px.slice(4)).toEqual([0, 0]);
  });

  it('places a box relative to the target for an element shot', () => {
    // Arrange
    const body = node('body', {}, [
      node('div', { id: 'storybook-root', box: [10, 10, 200, 40] }, [
        node('button', { box: [20, 15, 80, 30], computed: PADDED }),
      ]),
    ]);

    // Act
    const [button] = walk(body).elements;

    // Assert
    expect(button.rect).toEqual([10, 5, 80, 30]);
  });

  it('stamps each element it records, in the order it records them', () => {
    // Arrange
    const first = node('button', { computed: PADDED });
    const second = node('a', { computed: PADDED });
    const body = node('body', {}, [
      node('div', { id: 'storybook-root' }, [first, second]),
    ]);

    // Act
    walk(body);

    // Assert
    expect(
      [first, second].map((element) => element.getAttribute('data-vd-ledger')),
    ).toEqual(['0', '1']);
  });

  it('keeps no plain wrapper that measures nothing', () => {
    // Arrange
    const body = node('body', {}, [
      node('div', { id: 'storybook-root' }, [node('div', {}, [node('span')])]),
    ]);

    // Act
    const { elements } = walk(body);

    // Assert
    expect(elements).toEqual([]);
  });
});

/* ---- From the walk and the cascade to a ledger ------------------------------ */

/** What the walk returns for one element. */
const walked = (overrides = {}) => ({
  path: 'ds-dialog/ds-btn:2',
  anchor: 'ds-btn',
  rect: [912.5, 455, 131.27, 40],
  px: [8, 16, 8, 16, 8, 8],
  inline: [null, null, null, null, null, null],
  ...overrides,
});

/** An accessibility node as `Accessibility.getPartialAXTree` returns it. */
const axPayload = (role, name) => ({
  nodes: [{ ignored: false, role: { value: role }, name: { value: name } }],
});

const KEEP_IT_OPEN = Object.freeze({
  declarations: declarationsOf(recorded('button-design-system'), LEDGER.properties),
  ax: { role: 'button', name: 'Keep it open' },
});

const ledgerOf = ({
  elements = [walked()],
  traced = [KEEP_IT_OPEN],
  fullPage = true,
} = {}) =>
  buildLedger({
    key: 'organisms__desktop__dark__organisms-dialog--open',
    fullPage,
    collected: { scale: SCALE, elements },
    traced,
  });

describe('declarationsOf', () => {
  it('names what set each measured property, and leaves the rest of the payload behind', () => {
    // Arrange
    const matched = {
      ...payload({
        rules: [ruleWith([{ name: 'padding', value: '8px 16px' }])],
        inline: [{ name: 'gap', value: 'var(--space-2)' }],
      }),
      inherited: [{ matchedCSSRules: [ruleWith([{ name: 'gap', value: '1px' }])] }],
    };

    // Act
    const declarations = declarationsOf(matched, ['padding-left', 'row-gap']);

    // Assert
    expect(declarations).toEqual({
      'padding-left': { text: '16px', origin: 'regular' },
      'row-gap': { text: 'var(--space-2)', origin: 'inline' },
    });
  });

  it('says unknown for a property nothing in the payload set', () => {
    // Act
    const declarations = declarationsOf({}, ['padding-top']);

    // Assert
    expect(declarations).toEqual({ 'padding-top': { text: null, origin: 'unknown' } });
  });
});

describe('axOf', () => {
  it('reads the role and the name off the node the tree returns', () => {
    // Act
    const ax = axOf(axPayload('button', 'Keep it open'));

    // Assert
    expect(ax).toEqual({ role: 'button', name: 'Keep it open' });
  });

  it('reads nothing from an empty tree', () => {
    // Act
    const ax = axOf({ nodes: [] });

    // Assert
    expect(ax).toEqual({ role: '', name: '' });
  });
});

describe('labelOf', () => {
  it('names an element by its role and accessible name', () => {
    // Act
    const label = labelOf({ role: 'button', name: 'Keep it open' }, 'ds-dialog/ds-btn:2');

    // Assert
    expect(label).toBe('button "Keep it open"');
  });

  it.each([['none'], ['generic'], ['']])(
    'labels an element with no name by its last path segment, never by role "%s"',
    (role) => {
      // Act
      const label = labelOf({ role, name: '' }, 'ds-dialog/ds-stack:1');

      // Assert
      expect(label).toBe('ds-stack:1');
    },
  );

  it('keeps the name of a generic element, under its segment rather than "generic"', () => {
    // Act
    const label = labelOf({ role: 'generic', name: 'Totals' }, 'ds-card');

    // Assert
    expect(label).toBe('ds-card "Totals"');
  });
});

describe('buildLedger', () => {
  it('names the dialog’s button by its role and name, every padding a design token', () => {
    // Act
    const ledger = ledgerOf();

    // Assert
    const [button] = ledger.elements;
    expect({
      label: button?.label,
      padding: button?.readings
        .slice(0, 4)
        .map((reading) => [reading.px, reading.classification]),
      authored: button?.readings.slice(0, 2).map((reading) => reading.authored),
    }).toEqual({
      label: 'button "Keep it open"',
      padding: [
        [8, 'token'],
        [16, 'token'],
        [8, 'token'],
        [16, 'token'],
      ],
      authored: ['var(--space-2)', 'var(--space-4)'],
    });
  });

  it('reads one reading per measured property, in the policy’s order', () => {
    // Act
    const ledger = ledgerOf();

    // Assert
    expect(ledger.elements[0]?.readings.map((reading) => reading.property)).toEqual([
      ...LEDGER.properties,
    ]);
  });

  it('says where a rect is measured from: the document for a full-page story', () => {
    // Act & Assert
    expect([
      ledgerOf({ fullPage: true }).origin,
      ledgerOf({ fullPage: false }).origin,
    ]).toEqual(['document', 'target']);
  });

  it('falls back to the inline text for an element the trace never reached', () => {
    // Arrange
    const stack = walked({
      path: 'ds-stack',
      anchor: 'ds-stack',
      px: [0, 0, 0, 0, 8, 8],
      inline: [null, null, null, null, 'var(--space-2)', 'var(--space-2)'],
    });

    // Act
    const ledger = ledgerOf({ elements: [stack], traced: [] });

    // Assert
    expect(ledger.elements[0]?.readings[4]).toMatchObject({
      authored: 'var(--space-2)',
      origin: 'inline',
      classification: 'token',
    });
  });

  it('marks what the trace never reached as unknown, and still names its value', () => {
    // Act
    const ledger = ledgerOf({ elements: [walked()], traced: [] });

    // Assert
    expect(ledger.elements[0]?.readings[1]).toMatchObject({
      authored: null,
      origin: 'unknown',
      token: '--space-4',
      classification: 'raw-on-scale',
    });
  });

  it('labels an element the trace never reached by its path', () => {
    // Act
    const ledger = ledgerOf({ elements: [walked()], traced: [] });

    // Assert
    expect(ledger.elements[0]?.label).toBe('ds-btn:2');
  });

  it('records how many of its elements the trace reached', () => {
    // Act
    const ledger = ledgerOf({
      elements: [walked(), walked({ path: 'ds-btn:3' })],
      traced: [KEEP_IT_OPEN],
    });

    // Assert
    expect(ledger.traced).toBe(1);
  });

  it('writes how far the trace reached into the sidecar', () => {
    // Act
    const ledger = ledgerOf({ elements: [walked()], traced: [] });

    // Assert
    expect(JSON.parse(serializeLedger(ledger)).traced).toBe(0);
  });

  it('serializes to the same bytes whatever order the trace answered in', () => {
    // Arrange & Act
    const one = serializeLedger(ledgerOf());
    const two = serializeLedger(ledgerOf({ traced: [{ ...KEEP_IT_OPEN }] }));

    // Assert
    expect(one).toBe(two);
  });
});

describe('ledgerFile', () => {
  it('names the sidecar after the screenshot’s variant key', () => {
    // Act
    const file = ledgerFile(ledgerOf());

    // Assert
    expect(file.name).toBe(
      'organisms__desktop__dark__organisms-dialog--open.ledger.json',
    );
  });

  it('holds the serialized ledger', () => {
    // Act
    const ledger = ledgerOf();

    // Assert
    expect(ledgerFile(ledger).text).toBe(serializeLedger(ledger));
  });
});

describe('themeDrift', () => {
  /** @param {string} theme @param {object} ledger */
  const shot = (theme, ledger) => ({
    key: `organisms__desktop__${theme}__organisms-dialog--open`,
    tier: 'organisms',
    viewport: 'desktop',
    theme,
    id: 'organisms-dialog--open',
    ledger,
  });

  it('finds nothing when light and dark read the same spacing, wherever the boxes sit', () => {
    // Arrange
    const light = ledgerOf();
    const dark = ledgerOf({ elements: [walked({ rect: [900, 400, 131.27, 40] })] });

    // Act
    const drift = themeDrift([shot('light', light), shot('dark', dark)]);

    // Assert
    expect(drift).toEqual([]);
  });

  it('names the story and the reading where light and dark disagree', () => {
    // Arrange
    const light = ledgerOf();
    const dark = ledgerOf({ elements: [walked({ px: [8, 17, 8, 16, 8, 8] })] });

    // Act
    const drift = themeDrift([shot('light', light), shot('dark', dark)]);

    // Assert
    expect(drift).toEqual([
      'organisms-dialog--open desktop: light and dark spacing differ at button "Keep it open" padding-right (16px light, 17px dark)',
    ]);
  });

  it('names a story whose two themes measured a different number of elements', () => {
    // Arrange
    const light = ledgerOf();
    const dark = ledgerOf({
      elements: [walked(), walked({ path: 'ds-btn:3' })],
      traced: [KEEP_IT_OPEN, KEEP_IT_OPEN],
    });

    // Act
    const drift = themeDrift([shot('light', light), shot('dark', dark)]);

    // Assert
    expect(drift).toEqual([
      'organisms-dialog--open desktop: light measured 1 element(s), dark 2',
    ]);
  });

  // The trace stops at a budget, and where it stops differs per theme. An element one
  // side traced and the other did not reads `token` against `raw-on-scale` for the
  // same CSS, which is the trace's reach, not the theme's spacing.
  it('says a ledger is partial, never that spacing differs, when one side traced less', () => {
    // Arrange
    const elements = [walked(), walked({ path: 'ds-btn:3' })];
    const light = ledgerOf({ elements, traced: [KEEP_IT_OPEN, KEEP_IT_OPEN] });
    const dark = ledgerOf({ elements, traced: [KEEP_IT_OPEN] });

    // Act
    const drift = themeDrift([shot('light', light), shot('dark', dark)]);

    // Assert
    expect(drift).toEqual([
      'organisms-dialog--open desktop: the trace reached 2 of 2 element(s) in light, 1 in dark — a partial ledger is not compared',
    ]);
  });

  it('names the tokens when light and dark read the same px under different ones', () => {
    // Arrange
    const light = ledgerOf();
    const dark = structuredClone(ledgerOf());
    dark.elements[0].readings[1].token = '--space-5';

    // Act
    const drift = themeDrift([shot('light', light), shot('dark', dark)]);

    // Assert
    expect(drift).toEqual([
      'organisms-dialog--open desktop: light and dark spacing differ at button "Keep it open" padding-right (token --space-4 light, --space-5 dark)',
    ]);
  });

  it('names the classifications when only they differ', () => {
    // Arrange
    const light = ledgerOf();
    const dark = structuredClone(ledgerOf());
    dark.elements[0].readings[1].classification = 'raw-on-scale';

    // Act
    const drift = themeDrift([shot('light', light), shot('dark', dark)]);

    // Assert
    expect(drift).toEqual([
      'organisms-dialog--open desktop: light and dark spacing differ at button "Keep it open" padding-right (classification token light, raw-on-scale dark)',
    ]);
  });

  it('compares nothing a capture did not record in both themes', () => {
    // Act
    const drift = themeDrift([shot('light', ledgerOf()), shot('dark', null)]);

    // Assert
    expect(drift).toEqual([]);
  });

  // A story listed for the locale axis has one light shot per locale under the same
  // tier, viewport and id. Each dark locale is judged against its own light, never
  // against whichever light locale was read last.
  describe('a story captured in more than one locale', () => {
    /** @param {string} theme @param {string} locale @param {object} ledger */
    const localized = (theme, locale, ledger) => ({
      key: `templates__desktop__${theme}__${locale}__templates-landing--default`,
      tier: 'templates',
      viewport: 'desktop',
      theme,
      locale,
      id: 'templates-landing--default',
      ledger,
    });
    const es = () => ledgerOf({ elements: [walked({ px: [8, 20, 8, 20, 8, 8] })] });

    it("compares each locale's dark only with that locale's light", () => {
      // Act
      const drift = themeDrift([
        localized('light', 'en', ledgerOf()),
        localized('light', 'es', es()),
        localized('dark', 'en', ledgerOf()),
        localized('dark', 'es', es()),
      ]);

      // Assert
      expect(drift).toEqual([]);
    });

    it('prints a difference in one locale once, naming that locale', () => {
      // Arrange
      const darkEs = ledgerOf({ elements: [walked({ px: [8, 21, 8, 20, 8, 8] })] });

      // Act
      const drift = themeDrift([
        localized('light', 'en', ledgerOf()),
        localized('light', 'es', es()),
        localized('dark', 'en', ledgerOf()),
        localized('dark', 'es', darkEs),
      ]);

      // Assert
      expect(drift).toEqual([
        'templates-landing--default desktop es: light and dark spacing differ at button "Keep it open" padding-right (20px light, 21px dark)',
      ]);
    });

    it('leaves a story with no locale paired and named as before', () => {
      // Arrange
      const dark = ledgerOf({ elements: [walked({ px: [8, 17, 8, 16, 8, 8] })] });

      // Act
      const drift = themeDrift([
        localized('light', 'en', ledgerOf()),
        localized('dark', 'en', ledgerOf()),
        shot('light', ledgerOf()),
        shot('dark', dark),
      ]);

      // Assert
      expect(drift).toEqual([
        'organisms-dialog--open desktop: light and dark spacing differ at button "Keep it open" padding-right (16px light, 17px dark)',
      ]);
    });
  });
});

/* ---- Before against after --------------------------------------------------- */

/** One reading, named as the design token it equals when the scale has one — which
 *  is what `classify` answers for a value written through that token's own custom
 *  property, and the shape every case below starts from. */
const reads = (property, px, overrides = {}) => {
  const step = Object.entries(SCALE).find(([, value]) => value === px);

  return {
    property,
    px,
    authored: step ? `var(${step[0]})` : `${px}px`,
    origin: 'regular',
    token: step?.[0] ?? null,
    classification: step ? 'token' : px === 0 ? 'none' : 'off-scale',
    ...overrides,
  };
};

/** One element of a ledger, carrying only the readings a case is about. */
const element = ({
  path = 'ds-dialog/ds-btn:2',
  label = 'button "Keep it open"',
  rect = [912.5, 455, 131.27, 40],
  readings = [],
}) => ({ path, label, rect, readings });

/** A ledger over the given elements. */
const ledgerAround = (elements, origin = 'document') => ({
  schema: 1,
  key: 'organisms__desktop__dark__organisms-dialog--open',
  origin,
  scale: SCALE,
  elements,
});

/** The dialog's button as the design system styles it, and as the browser does
 *  when the class is gone: the real regression x-visual-diff-pages draws. */
const STYLED = element({
  readings: [
    reads('padding-top', 8),
    reads('padding-right', 16),
    reads('padding-bottom', 8),
    reads('padding-left', 16),
  ],
});
const BARE = element({
  path: 'ds-dialog/button:2',
  readings: [
    reads('padding-top', 1, { origin: 'user-agent', token: '--space-1' }),
    reads('padding-right', 6, { origin: 'user-agent', token: '--space-1' }),
    reads('padding-bottom', 1, { origin: 'user-agent', token: '--space-1' }),
    reads('padding-left', 6, { origin: 'user-agent', token: '--space-1' }),
  ],
});

describe('pairKey', () => {
  it('keys an element by the name the accessibility tree gave it', () => {
    // Act
    const key = pairKey(STYLED, [STYLED]);

    // Assert
    expect(key).toBe('button "Keep it open"');
  });

  // `labelOf` falls back to the last path segment for an element with no name, so a
  // label that IS that segment is no name at all — and a path pairs it as well as
  // anything can.
  it('falls back to the path for an element the tree never named', () => {
    // Arrange
    const stack = element({ path: 'ds-dialog/ds-stack:1', label: 'ds-stack:1' });

    // Act
    const key = pairKey(stack, [stack]);

    // Assert
    expect(key).toBe('ds-dialog/ds-stack:1');
  });

  // Two elements that answer to one name cannot tell each other apart, so the name
  // is worse than the path: it would pair the first with the second.
  it('falls back to the path for a name two elements share', () => {
    // Arrange
    const twin = element({ path: 'ds-dialog/ds-btn:3' });
    const siblings = [STYLED, twin];

    // Act
    const key = pairKey(twin, siblings);

    // Assert
    expect(key).toBe('ds-dialog/ds-btn:3');
  });
});

describe('pairLedgers', () => {
  it('says nothing about a variant neither set measured', () => {
    // Act
    const paired = pairLedgers(null, null);

    // Assert
    expect(paired).toEqual({ mode: null, changes: [] });
  });

  // A before side alone is a variant the after capture no longer has. There is
  // nothing to show beside an after screenshot that does not exist.
  it('says nothing when only the before side measured a ledger', () => {
    // Act
    const paired = pairLedgers(ledgerAround([STYLED]), null);

    // Assert
    expect(paired).toEqual({ mode: null, changes: [] });
  });

  it('reports nothing for a property whose value and token both stayed', () => {
    // Act
    const paired = pairLedgers(ledgerAround([STYLED]), ledgerAround([STYLED]));

    // Assert
    expect(paired).toEqual({ mode: 'changed', changes: [] });
  });

  // The same 16px and the same nearest step on both sides: only the authoring moved,
  // from the design token to a literal that happens to equal it. That is the
  // "should be --space-4" the readings exist to name, invisible to px and token alone.
  it('reports a token swapped for the literal it equals, though no pixel moved', () => {
    // Arrange
    const literal = element({
      readings: [
        reads('padding-right', 16, { authored: '16px', classification: 'raw-on-scale' }),
      ],
    });
    const tokened = element({ readings: [reads('padding-right', 16)] });

    // Act
    const paired = pairLedgers(ledgerAround([tokened]), ledgerAround([literal]));

    // Assert
    expect(paired.changes).toEqual([
      {
        label: 'button "Keep it open"',
        property: 'padding-right',
        change: 'changed',
        before: {
          px: 16,
          token: '--space-4',
          origin: 'regular',
          classification: 'token',
        },
        after: {
          px: 16,
          token: '--space-4',
          origin: 'regular',
          classification: 'raw-on-scale',
        },
        rect: [912.5, 455, 131.27, 40],
      },
    ]);
  });

  it('reports an off-scale value whose nearest step moved, though its pixels did not', () => {
    // Arrange
    const before = element({
      readings: [reads('padding-right', 18, { token: '--space-4' })],
    });
    const after = element({
      readings: [reads('padding-right', 18, { token: '--space-5' })],
    });

    // Act
    const paired = pairLedgers(ledgerAround([before]), ledgerAround([after]));

    // Assert
    expect(paired.changes.map((change) => change.after?.token)).toEqual(['--space-5']);
  });

  it('reports the dialog’s button falling off the scale, property by property', () => {
    // Act
    const paired = pairLedgers(ledgerAround([STYLED]), ledgerAround([BARE]));

    // Assert
    expect(paired.changes).toEqual([
      {
        label: 'button "Keep it open"',
        property: 'padding-top',
        change: 'changed',
        before: { px: 8, token: '--space-2', origin: 'regular', classification: 'token' },
        after: {
          px: 1,
          token: '--space-1',
          origin: 'user-agent',
          classification: 'off-scale',
        },
        rect: [912.5, 455, 131.27, 40],
      },
      {
        label: 'button "Keep it open"',
        property: 'padding-right',
        change: 'changed',
        before: {
          px: 16,
          token: '--space-4',
          origin: 'regular',
          classification: 'token',
        },
        after: {
          px: 6,
          token: '--space-1',
          origin: 'user-agent',
          classification: 'off-scale',
        },
        rect: [912.5, 455, 131.27, 40],
      },
      {
        label: 'button "Keep it open"',
        property: 'padding-bottom',
        change: 'changed',
        before: { px: 8, token: '--space-2', origin: 'regular', classification: 'token' },
        after: {
          px: 1,
          token: '--space-1',
          origin: 'user-agent',
          classification: 'off-scale',
        },
        rect: [912.5, 455, 131.27, 40],
      },
      {
        label: 'button "Keep it open"',
        property: 'padding-left',
        change: 'changed',
        before: {
          px: 16,
          token: '--space-4',
          origin: 'regular',
          classification: 'token',
        },
        after: {
          px: 6,
          token: '--space-1',
          origin: 'user-agent',
          classification: 'off-scale',
        },
        rect: [912.5, 455, 131.27, 40],
      },
    ]);
  });

  // The label pairs them, so the path moving from `ds-btn:2` to `button:2` — which
  // is what losing the class does to the walk — is not a disappearance.
  it('pairs an element whose path moved but whose name did not', () => {
    // Act
    const paired = pairLedgers(ledgerAround([STYLED]), ledgerAround([BARE]));

    // Assert
    expect(paired.changes.map((change) => change.change)).toEqual([
      'changed',
      'changed',
      'changed',
      'changed',
    ]);
  });

  // A padding that went away is still that element's spacing having changed. Read
  // as `gone`, it would report the whole element as having disappeared.
  it('reports a padding that fell to zero as changed, never as gone', () => {
    // Arrange
    const flattened = element({
      readings: [reads('padding-right', 0)],
    });

    // Act
    const paired = pairLedgers(
      ledgerAround([element({ readings: [reads('padding-right', 16)] })]),
      ledgerAround([flattened]),
    );

    // Assert
    expect(paired.changes).toEqual([
      {
        label: 'button "Keep it open"',
        property: 'padding-right',
        change: 'changed',
        before: {
          px: 16,
          token: '--space-4',
          origin: 'regular',
          classification: 'token',
        },
        after: { px: 0, token: null, origin: 'regular', classification: 'none' },
        rect: [912.5, 455, 131.27, 40],
      },
    ]);
  });

  it('reports an element only the after side has as appeared, with its own rect', () => {
    // Act
    const paired = pairLedgers(ledgerAround([]), ledgerAround([STYLED]));

    // Assert
    expect(paired.changes).toMatchObject([
      { property: 'padding-top', change: 'appeared', before: null, rect: STYLED.rect },
      { property: 'padding-right', change: 'appeared', before: null },
      { property: 'padding-bottom', change: 'appeared', before: null },
      { property: 'padding-left', change: 'appeared', before: null },
    ]);
  });

  it('reports an element only the before side has as gone, with no rect', () => {
    // Act
    const paired = pairLedgers(ledgerAround([STYLED]), ledgerAround([]));

    // Assert
    expect(paired.changes).toMatchObject([
      { property: 'padding-top', change: 'gone', after: null, rect: null },
      { property: 'padding-right', change: 'gone', after: null, rect: null },
      { property: 'padding-bottom', change: 'gone', after: null, rect: null },
      { property: 'padding-left', change: 'gone', after: null, rect: null },
    ]);
  });

  // An element that came or went lists the spacing it has, and a property it never
  // set is not spacing it has.
  it('lists no `none` reading for an element that came or went', () => {
    // Arrange
    const empty = element({ readings: [reads('row-gap', 0), reads('padding-top', 8)] });

    // Act
    const paired = pairLedgers(ledgerAround([]), ledgerAround([empty]));

    // Assert
    expect(paired.changes.map((change) => change.property)).toEqual(['padding-top']);
  });

  // The after side is what a reader is looking at, so it leads; a before-only
  // element has nowhere else to go than after everything that is still there.
  it('reads after-side document order first, then what the before side lost', () => {
    // Arrange
    const kept = element({ path: 'ds-card', label: 'ds-card' });
    const lost = element({
      path: 'ds-dialog/ds-stack:1',
      label: 'ds-stack:1',
      readings: [reads('row-gap', 8)],
    });
    const added = element({
      path: 'ds-tag',
      label: 'ds-tag',
      readings: [reads('row-gap', 4)],
    });

    // Act
    const paired = pairLedgers(ledgerAround([kept, lost]), ledgerAround([kept, added]));

    // Assert
    expect(paired.changes.map((change) => [change.label, change.change])).toEqual([
      ['ds-tag', 'appeared'],
      ['ds-stack:1', 'gone'],
    ]);
  });

  it('orders one element’s properties as the policy does', () => {
    // Arrange
    const shuffled = element({
      readings: [reads('row-gap', 8), reads('padding-left', 6), reads('padding-top', 6)],
    });

    // Act
    const paired = pairLedgers(ledgerAround([]), ledgerAround([shuffled]));

    // Assert
    expect(paired.changes.map((change) => change.property)).toEqual([
      'padding-top',
      'padding-left',
      'row-gap',
    ]);
  });

  // `baselines` carries no ledgers by construction, so a compare against the corpus
  // has only one side to read. What it can still say is which spacing is not a
  // design token — and nothing at all about what moved.
  it('keeps only the off-scale and raw-on-scale readings of an after-only capture', () => {
    // Arrange
    const mixed = element({
      readings: [
        reads('padding-top', 8),
        reads('padding-right', 6),
        reads('padding-bottom', 16, { authored: '16px', classification: 'raw-on-scale' }),
        reads('padding-left', 0),
        reads('row-gap', 2, { classification: 'exempt', token: null }),
      ],
    });

    // Act
    const paired = pairLedgers(null, ledgerAround([mixed]));

    // Assert
    expect({
      mode: paired.mode,
      changes: paired.changes.map((change) => [change.property, change.change]),
    }).toEqual({
      mode: 'after-only',
      changes: [
        ['padding-right', 'present'],
        ['padding-bottom', 'present'],
      ],
    });
  });

  it('names the after side of a present reading and leaves the before side empty', () => {
    // Act
    const paired = pairLedgers(null, ledgerAround([BARE]));

    // Assert
    expect(paired.changes[0]).toEqual({
      label: 'button "Keep it open"',
      property: 'padding-top',
      change: 'present',
      before: null,
      after: {
        px: 1,
        token: '--space-1',
        origin: 'user-agent',
        classification: 'off-scale',
      },
      rect: [912.5, 455, 131.27, 40],
    });
  });
});

describe('serializeLedgerReport', () => {
  const report = () => ({
    key: 'organisms__desktop__dark__organisms-dialog--open',
    mode: 'changed',
    origin: 'document',
    changes: pairLedgers(ledgerAround([STYLED]), ledgerAround([BARE])).changes,
  });

  it('writes the same bytes for the same report', () => {
    // Arrange
    const first = serializeLedgerReport(report());

    // Act
    const second = serializeLedgerReport(report());

    // Assert
    expect(second).toBe(first);
  });

  it('writes the same bytes whatever order the keys arrived in', () => {
    // Arrange
    const ordered = serializeLedgerReport(report());

    // Act
    const shuffled = serializeLedgerReport(reversedKeys(report()));

    // Assert
    expect(shuffled).toBe(ordered);
  });

  it('stamps the schema, the key, the mode and where a rect is measured from', () => {
    // Act
    const parsed = JSON.parse(serializeLedgerReport(report()));

    // Assert
    expect(parsed).toMatchObject({
      schema: 1,
      key: 'organisms__desktop__dark__organisms-dialog--open',
      mode: 'changed',
      origin: 'document',
    });
  });

  it('rounds every number to the policy’s decimals', () => {
    // Arrange
    const one = element({
      rect: [280.27419, 462.906, 106.1904, 30],
      readings: [reads('padding-top', 6.004)],
    });

    // Act
    const parsed = JSON.parse(
      serializeLedgerReport({
        key: 'k',
        mode: 'after-only',
        origin: 'target',
        changes: pairLedgers(null, ledgerAround([one])).changes,
      }),
    );

    // Assert
    expect(parsed.changes[0]).toMatchObject({
      after: { px: 6 },
      rect: [280.27, 462.91, 106.19, 30],
    });
  });
});
