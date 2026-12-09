// @ts-nocheck — runs inside the browser through `page.evaluate`, so it is plain DOM code
// that Playwright serialises; it may close over nothing outside itself.
//
// Numbers drawn by CSS counters reach the page as generated content no DOM API exposes
// as text: a `::before` whose `content` is `counter(name) '. '`, and the marker of a
// list item. extract-page.mjs measures generated content only when it is a literal
// string, so without this a tile drew every numbered step without its number, and
// neither --preview nor --verify noticed a few glyphs.
//
// Run before extractPage, this restates each one as the literal it renders, one rule
// per element in a `<style>` it appends:
//   - a `::before` or `::after` whose content uses `counter()` keeps its own style and
//     gets the resolved string as its content (`!important`, since the rule that set
//     the counter is usually the more specific);
//   - an `inside` list marker becomes a `::before` carrying the marker's text and its
//     `::marker` style, and the item's own marker is turned off, so the line lays out
//     as it did.
// An `outside` marker is left alone: it hangs outside the item's box, where a
// `::before` does not go, and is still not drawn.
//
// Only what the drawn pages use is resolved: decimal numbers and the three bullet
// glyphs. A counter counts as CSS Lists 3 says: each element inherits its parent's
// counters and those an earlier sibling opened, at the values the element before it in
// document order reached, then applies its own reset and increment. So a heading that
// resets the steps after it restarts them, and a nested list's count stays inside it.
// A list item's number is its list's `start` plus its place among the list's items.
//
// Still not resolved, and on no drawn page today:
//   - a counter style other than decimal (`counter(n, upper-roman)`) is drawn as
//     decimal;
//   - `counters()`, `attr()`, `counter-set` and a `reversed(name)` reset are not
//     read, nor a `<li value>` or an `<ol reversed>`;
//   - a `::before` or `::after` with its own `counter-increment` is counted as its
//     element.
//
// scripts/__tests__/list-markers.test.ts pins the counting and the rule text against a
// faked DOM; whether the restated content looks right is still the pixels' to judge.

/** @returns {{ counters: number, markers: number }} what it restated, for the log */
export function materializeMarkers() {
  const GLYPH = {
    disc: '• ',
    circle: '◦ ',
    square: '▪ ',
    'disclosure-closed': '▸ ',
    'disclosure-open': '▾ ',
  };
  const MARKER_PROPS = [
    'color',
    'font-family',
    'font-size',
    'font-style',
    'font-weight',
    'font-variant-numeric',
  ];
  const style = (el, pseudo) => getComputedStyle(el, pseudo);

  /** The amount `name` carries in a computed `counter-reset` or `counter-increment`. */
  function amount(value, name) {
    const words = String(value).split(/\s+/);
    const at = words.indexOf(name);
    return at < 0 ? null : Number(words[at + 1]);
  }

  // CSS Lists 3's counters, for one name: each element's set is a stack of
  // { origin, value }, the element whose reset (or first increment) opened it.
  const countersByName = new Map();
  /** Inherit: the parent's counters, those an earlier sibling opened, and the values
   * the element just before this one in document order reached. */
  function inherited(el, before, sets) {
    const own = (sets.get(el.parentElement) ?? []).map((c) => ({ ...c }));
    for (const c of sets.get(el.previousElementSibling) ?? []) {
      if (!own.some((o) => o.origin === c.origin)) own.push({ ...c });
    }
    for (const c of sets.get(before) ?? []) {
      const same = own.find((o) => o.origin === c.origin);
      if (same) same.value = c.value;
    }
    return own;
  }
  /** A reset, or an increment with no counter to add to, opens a counter here. Only
   * the innermost counter is ever read (`counter()`, not `counters()`), so the one a
   * sibling opened is shadowed rather than removed. */
  const instantiate = (own, el, value) => own.push({ origin: el, value });
  function ownCounters(el, before, sets, name) {
    const own = inherited(el, before, sets);
    const reset = amount(style(el).counterReset, name);
    if (reset !== null) instantiate(own, el, reset);
    const step = amount(style(el).counterIncrement, name);
    if (step === null) return own;
    if (own.length === 0) instantiate(own, el, 0);
    own.at(-1).value += step;
    return own;
  }
  function countersOf(name) {
    if (countersByName.has(name)) return countersByName.get(name);
    const sets = new Map();
    const all = [...document.querySelectorAll('*')];
    all.forEach((el, i) => sets.set(el, ownCounters(el, all[i - 1], sets, name)));
    countersByName.set(name, sets);
    return sets;
  }
  const counterValue = (el, name) => countersOf(name).get(el).at(-1)?.value ?? 0;

  /** A CSS escape's character: a hex code point (Chrome writes `\A` as `\a `), or
   * the character itself. Zero, a surrogate or past U+10FFFF reads as U+FFFD. */
  function unescapeCss(_, hex, char) {
    if (hex === undefined) return char;
    const code = parseInt(hex, 16);
    const character = code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
    return character ? String.fromCodePoint(code) : '\ufffd';
  }
  /** One token of a computed `content`: a quoted string, or `counter(name[, style])`. */
  function token(part, el) {
    if (part.startsWith('"')) {
      return part.slice(1, -1).replace(/\\(?:([0-9a-fA-F]{1,6}) ?|(.))/g, unescapeCss);
    }
    return String(counterValue(el, part.slice(8, -1).split(',')[0].trim()));
  }
  /** `text` as a CSS string: quotes and backslashes escaped, control characters as
   * hex escapes, so a line break stays one. */
  const cssString = (text) =>
    `"${text
      .replace(/["\\]/g, '\\$&')
      .replace(/[\u0000-\u001f\u007f]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;
  function resolve(content, el) {
    const parts = String(content).match(/"(?:[^"\\]|\\.)*"|counter\([^)]*\)/g);
    return parts.map((part) => token(part, el)).join('');
  }
  function itemNumber(li) {
    const list = li.parentElement;
    const items = [...list.children].filter((c) => style(c).display === 'list-item');
    return (list.start ?? 1) + items.indexOf(li);
  }
  const isEmpty = (content) => content === 'none' || content === 'normal';
  const drawsInsideMarker = (cs) =>
    cs.display === 'list-item' &&
    cs.listStylePosition === 'inside' &&
    cs.listStyleType !== 'none' &&
    cs.listStyleImage === 'none';

  const rules = [];
  const tag = (el, kind) => {
    const sel = `[data-pz-${kind}="${rules.length}"]`;
    el.setAttribute(`data-pz-${kind}`, String(rules.length));
    return sel;
  };
  function counterRule(el, p) {
    const content = style(el, `::${p}`).content;
    if (!/counter\(/.test(content)) return;
    const text = cssString(resolve(content, el));
    rules.push(`${tag(el, `counter-${p}`)}::${p}{content:${text}!important}`);
  }
  function markerRule(el) {
    const cs = style(el);
    if (!drawsInsideMarker(cs) || !isEmpty(style(el, '::before').content)) return;
    const marker = style(el, '::marker');
    const look = MARKER_PROPS.map((prop) => `${prop}:${marker.getPropertyValue(prop)}`);
    const text = cssString(GLYPH[cs.listStyleType] ?? `${itemNumber(el)}. `);
    const sel = tag(el, 'marker');
    rules.push(
      `${sel}{list-style-type:none!important}${sel}::before{content:${text}!important;white-space:pre;${look.join(';')}}`,
    );
  }

  let counters = 0;
  for (const el of document.querySelectorAll('*')) {
    const before = rules.length;
    counterRule(el, 'before');
    counterRule(el, 'after');
    counters += rules.length - before;
    markerRule(el);
  }
  const sheet = document.createElement('style');
  sheet.textContent = rules.join('\n');
  document.head.append(sheet);
  return { counters, markers: rules.length - counters };
}
