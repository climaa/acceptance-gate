// @ts-nocheck — a part of extractPage (../extract-page.mjs), which runs in the browser:
// it may close over nothing outside itself, and takes the parts it uses as arguments.
//
// What the browser paints inside a form control: a select's chosen option and, when it
// keeps its native look, its chevron; a text field's or a textarea's text; a radio or
// a checkbox.
export function createControls({ ops, frame, colours, texts }) {
  const { sx, sy, opac } = frame;
  const { parseColor, withAlpha, tokenColour } = colours;
  const { fieldText, areaText } = texts;
  // A field whose text is its own characters: a password's dots are not drawn.
  const TEXT_FIELD = /^(text|search|email|url|tel|number)$/;
  const control = (el, cs) => {
    const r = el.getBoundingClientRect();
    const x = r.left + sx,
      y = r.top + sy;
    if (el.tagName === 'SELECT') {
      const col = withAlpha(parseColor(cs.color), opac(el));
      fieldText(el.options[el.selectedIndex]?.text ?? '', x, y, r, cs, col);
      // `appearance: none` paints no chevron: such a select draws its own.
      if (cs.appearance === 'none') return;
      const cx = x + r.width - 13,
        cy = y + r.height / 2;
      ops.push({
        t: 'ps',
        d: `M${(cx - 4).toFixed(2)} ${(cy - 2).toFixed(2)}L${cx.toFixed(2)} ${(cy + 2).toFixed(2)}L${(cx + 4).toFixed(2)} ${(cy - 2).toFixed(2)}`,
        sw: 1.8,
        cap: 'round',
        join: 'round',
        c: col,
      });
    } else if (
      el.tagName === 'TEXTAREA' ||
      (el.tagName === 'INPUT' && TEXT_FIELD.test(el.type))
    ) {
      const shown = el.value || el.placeholder;
      if (!shown) return;
      const ink = el.value ? cs : getComputedStyle(el, '::placeholder');
      const col = withAlpha(parseColor(ink.color), opac(el));
      if (el.tagName === 'TEXTAREA') areaText(shown, x, y, r, cs, col);
      else fieldText(shown, x, y, r, cs, col);
    } else if (el.type === 'radio' || el.type === 'checkbox') {
      const cx = x + r.width / 2,
        cy = y + r.height / 2,
        rr = Math.min(r.width, r.height) / 2 - 0.5;
      ops.push({
        t: 'es',
        x: cx,
        y: cy,
        rx: rr,
        ry: rr,
        sw: 1,
        c: tokenColour(
          el,
          ['--color-border-strong', '--color-border'],
          parseColor(cs.color),
        ),
      });
      if (el.checked)
        ops.push({
          t: 'e',
          x: cx,
          y: cy,
          rx: rr - 3,
          ry: rr - 3,
          c: tokenColour(el, ['--color-accent'], parseColor(cs.color)),
        });
    }
  };
  return { control };
}
