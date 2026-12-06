// @ts-nocheck — runs inside the browser through `page.evaluate`, so it is plain DOM code
// that Playwright serialises; it may close over nothing outside itself.
//
// Numbers drawn by CSS counters reach the page as generated content no DOM API exposes
// as text: a `::before` whose `content` is `counter(name) '. '`, and the marker of a
// list item. extract-page.mjs measures generated content only when it is a literal
// string, so without this a tile drew every numbered step without its number, and
// neither --preview nor --verify noticed a few glyphs.
//
// Run before extractPage, this resolves each one to the literal it renders and states
// it again as a literal, one rule per element in a `<style>` it appends:
//   - a `::before` or `::after` whose content uses `counter()` keeps its own style and
//     gets the resolved string as its content (`!important`, since the rule that set
//     the counter is usually the more specific);
//   - an `inside` list marker becomes a `::before` carrying the marker's text and its
//     `::marker` style, and the item's own marker is turned off, so the line lays out
//     as it did.
// An `outside` marker is left alone: it hangs outside the item's box, where a
// `::before` does not go, and is still not drawn.
//
// Counters are resolved the way a flat use of them works: the nearest ancestor that
// resets the counter opens its scope, and every element from there to the one drawing
// it, in document order, adds its increment. A counter reset again inside that scope,
// or one reset on a sibling, is not modelled. A list item's number is its list's
// `start` plus its place among the list's items, an item's `value` restarting the
// count.

/** @returns {{ counters: number, markers: number }} what it restated, for the log */
export function materializeMarkers() {
  const NUMERIC = {
    decimal: (n) => String(n),
    'decimal-leading-zero': (n) => String(n).padStart(2, '0'),
    'lower-alpha': (n) => alpha(n).toLowerCase(),
    'lower-latin': (n) => alpha(n).toLowerCase(),
    'upper-alpha': (n) => alpha(n),
    'upper-latin': (n) => alpha(n),
    'lower-roman': (n) => roman(n).toLowerCase(),
    'upper-roman': (n) => roman(n),
  };
  const GLYPH = { disc: '•', circle: '◦', square: '▪' };
  const MARKER_PROPS = [
    'color',
    'font-family',
    'font-size',
    'font-style',
    'font-weight',
    'font-variant-numeric',
  ];

  function alpha(n) {
    let s = '';
    for (let k = n; k > 0; k = Math.floor((k - 1) / 26))
      s = String.fromCharCode(65 + ((k - 1) % 26)) + s;
    return s || String(n);
  }
  function roman(n) {
    const table = [
      [1000, 'M'],
      [900, 'CM'],
      [500, 'D'],
      [400, 'CD'],
      [100, 'C'],
      [90, 'XC'],
      [50, 'L'],
      [40, 'XL'],
      [10, 'X'],
      [9, 'IX'],
      [5, 'V'],
      [4, 'IV'],
      [1, 'I'],
    ];
    let s = '';
    let k = n;
    for (const [v, r] of table) for (; k >= v; k -= v) s += r;
    return s || String(n);
  }
  /** `none`, or `a 1 b 2` as computed, read as [name, amount] pairs. */
  function pairs(value) {
    const words = value && value !== 'none' ? value.trim().split(/\s+/) : [];
    const out = [];
    for (let i = 0; i < words.length; i += 2) out.push([words[i], Number(words[i + 1])]);
    return out;
  }
  function amount(value, name) {
    const hit = pairs(value).find(([n]) => n === name);
    return hit ? hit[1] : null;
  }
  function scopeOf(el, name) {
    for (let a = el; a; a = a.parentElement) {
      const reset = amount(getComputedStyle(a).counterReset, name);
      if (reset !== null) return { root: a, start: reset };
    }
    return { root: document.documentElement, start: 0 };
  }
  function counterValue(el, name) {
    const { root, start } = scopeOf(el, name);
    let n = start;
    for (const e of [root, ...root.querySelectorAll('*')]) {
      const step = amount(getComputedStyle(e).counterIncrement, name);
      if (step !== null) n += step;
      if (e === el) break;
    }
    return n;
  }
  function itemNumber(li) {
    const list = li.parentElement;
    let n = (list && list.start) || 1;
    for (const item of list ? list.children : [li]) {
      if (item.hasAttribute && item.hasAttribute('value')) n = Number(item.value);
      if (item === li) return n;
      if (getComputedStyle(item).display === 'list-item') n += 1;
    }
    return n;
  }
  function format(n, type) {
    return (NUMERIC[type] || NUMERIC.decimal)(n);
  }
  /** A computed `content` as the text it renders, or null when it holds no counter. */
  function resolve(content, el) {
    if (!/counters?\(/.test(content)) return null;
    let text = '';
    for (const m of content.matchAll(/"((?:[^"\\]|\\.)*)"|counters?\(([^)]*)\)/g)) {
      if (m[1] !== undefined) text += m[1].replace(/\\(.)/g, '$1');
      else {
        const [name, ...rest] = m[2]
          .split(',')
          .map((s) => s.trim().replace(/^"|"$/g, ''));
        text += format(counterValue(el, name), rest[rest.length - 1]);
      }
    }
    return text;
  }
  function markerText(li, type) {
    if (GLYPH[type]) return `${GLYPH[type]} `;
    return `${format(itemNumber(li), type)}. `;
  }

  const rules = [];
  let counters = 0;
  let markers = 0;
  const tag = (el, kind) => {
    const id = String(rules.length);
    el.setAttribute(`data-pz-${kind}`, id);
    return `[data-pz-${kind}="${id}"]`;
  };
  for (const el of document.querySelectorAll('*')) {
    for (const p of ['before', 'after']) {
      const text = resolve(getComputedStyle(el, `::${p}`).content || '', el);
      if (text === null) continue;
      rules.push(
        `${tag(el, `counter-${p}`)}::${p}{content:${JSON.stringify(text)}!important}`,
      );
      counters += 1;
    }
    const cs = getComputedStyle(el);
    if (
      cs.display !== 'list-item' ||
      cs.listStylePosition !== 'inside' ||
      cs.listStyleType === 'none' ||
      cs.listStyleImage !== 'none'
    )
      continue;
    const before = getComputedStyle(el, '::before').content;
    if (before && before !== 'none' && before !== 'normal') continue;
    const marker = getComputedStyle(el, '::marker');
    const style = MARKER_PROPS.map((prop) => `${prop}:${marker.getPropertyValue(prop)}`);
    const sel = tag(el, 'marker');
    rules.push(
      `${sel}{list-style-type:none!important}${sel}::before{content:${JSON.stringify(markerText(el, cs.listStyleType))}!important;white-space:pre;${style.join(';')}}`,
    );
    markers += 1;
  }
  if (rules.length) {
    const sheet = document.createElement('style');
    sheet.textContent = rules.join('\n');
    document.head.append(sheet);
  }
  return { counters, markers };
}
