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
// glyphs. A counter counts from the nearest ancestor that resets it, adding every
// increment in document order up to the element drawing it; a list item's number is
// its list's `start` plus its place among the list's items.
//
// That model is simpler than CSS's, and these cases come out wrong. None is on a drawn
// page today (the manual's tour and the typed StepList are flat, decimal and reset by
// their own list):
//   - an increment inside a nested list that resets the same counter is still added
//     to the outer items after it;
//   - a reset on an earlier sibling (an `h2` resetting the steps below it) is not
//     seen: the scope is searched among ancestors only;
//   - `<ol start="0">` numbers from 1;
//   - a hex escape in a quoted part (`"\a "`, how Chrome writes `"\A"`) reads as its
//     letters, not the character;
//   - a counter style other than decimal (`counter(n, upper-roman)`) is drawn as
//     decimal;
//   - `counters()` and `attr()` are not resolved.
//
// scripts/__tests__/list-markers.test.ts pins the counting and the rule text against a
// faked DOM; whether the restated content looks right is still the pixels' to judge.

/** @returns {{ counters: number, markers: number }} what it restated, for the log */
export function materializeMarkers() {
  const GLYPH = { disc: '• ', circle: '◦ ', square: '▪ ' };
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
  function scopeOf(el, name) {
    let a = el;
    while (a && amount(style(a).counterReset, name) === null) a = a.parentElement;
    return a || document.documentElement;
  }
  function counterValue(el, name) {
    const root = scopeOf(el, name);
    const all = [root, ...root.querySelectorAll('*')];
    const start = amount(style(root).counterReset, name) ?? 0;
    const step = (e) => amount(style(e).counterIncrement, name) ?? 0;
    return all.slice(0, all.indexOf(el) + 1).reduce((n, e) => n + step(e), start);
  }
  /** One token of a computed `content`: a quoted string, or `counter(name[, style])`. */
  function token(part, el) {
    if (part.startsWith('"')) return part.slice(1, -1).replace(/\\(.)/g, '$1');
    return String(counterValue(el, part.slice(8, -1).split(',')[0].trim()));
  }
  function resolve(content, el) {
    const parts = String(content).match(/"(?:[^"\\]|\\.)*"|counter\([^)]*\)/g);
    return parts.map((part) => token(part, el)).join('');
  }
  function itemNumber(li) {
    const list = li.parentElement;
    const items = [...list.children].filter((c) => style(c).display === 'list-item');
    return (list.start || 1) + items.indexOf(li);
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
    const text = JSON.stringify(resolve(content, el));
    rules.push(`${tag(el, `counter-${p}`)}::${p}{content:${text}!important}`);
  }
  function markerRule(el) {
    const cs = style(el);
    if (!drawsInsideMarker(cs) || !isEmpty(style(el, '::before').content)) return;
    const marker = style(el, '::marker');
    const look = MARKER_PROPS.map((prop) => `${prop}:${marker.getPropertyValue(prop)}`);
    const text = JSON.stringify(GLYPH[cs.listStyleType] ?? `${itemNumber(el)}. `);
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
