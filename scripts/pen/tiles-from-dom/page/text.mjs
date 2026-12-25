// @ts-nocheck — a part of extractPage (../extract-page.mjs), which runs in the browser:
// it may close over nothing outside itself, and takes the parts it uses as arguments.
//
// Text: a node's characters one line box at a time, and the single line a form control
// shows, which no DOM node holds.
export function createText({ ops, frame, colours }) {
  const { sx, sy, clipFor, opac } = frame;
  const { parseColor, withAlpha } = colours;
  const ascentCache = new Map();
  const cv = document.createElement('canvas').getContext('2d');
  const ascent = (cs) => {
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if (!ascentCache.has(font)) {
      cv.font = font;
      ascentCache.set(font, cv.measureText('Hg').fontBoundingBoxAscent);
    }
    return ascentCache.get(font);
  };
  // One line of text a form control shows, centred in its box after its border and
  // padding: a select's chosen option, a text field's value or else its placeholder.
  const fieldText = (s, x, y, r, cs, c) => {
    cv.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const mt = cv.measureText('Hg');
    const base =
      y +
      (r.height - mt.fontBoundingBoxAscent - mt.fontBoundingBoxDescent) / 2 +
      mt.fontBoundingBoxAscent;
    ops.push({
      t: 't',
      x: x + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft),
      y: base,
      s,
      lead: 0,
      ff: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
      fs: parseFloat(cs.fontSize),
      fw: cs.fontWeight,
      it: false,
      ls: 0,
      c,
    });
  };

  // Whether a character's box has its centre outside the clip `c`.
  const outsideClip = (q, c) => {
    if (!c) return false;
    const cx = q.left + sx + q.width / 2,
      cy = q.top + sy + q.height / 2;
    return cx < c[0] || cx > c[2] || cy < c[1] || cy > c[3];
  };

  // The first box of character `i` of a text node, or null when it paints nothing
  // that counts: no box, a collapsed whitespace, or a centre outside the clip.
  const charBox = (rg, node, i, c) => {
    rg.setStart(node, i);
    rg.setEnd(node, i + 1);
    const rects = rg.getClientRects();
    if (!rects.length) return null;
    const q = rects[0];
    if (q.width < 0.01 && /\s/.test(node.data[i])) return null;
    return outsideClip(q, c) ? null : q;
  };

  // A text node's characters grouped into line boxes: a new line starts where the
  // top moves or the pen jumps back, and never on whitespace.
  const textLines = (node, c) => {
    const data = node.data;
    const rg = document.createRange();
    const lines = [];
    let cur = null;
    for (let i = 0; i < data.length; i += 1) {
      const q = charBox(rg, node, i, c);
      if (!q) continue;
      const ws = /\s/.test(data[i]);
      const top = q.top + sy;
      if (!cur || Math.abs(top - cur.top) > 1 || q.left + sx < cur.right - 1) {
        cur = ws ? null : { top, left: q.left + sx, right: q.right + sx, s: '' };
        if (!cur) continue;
        lines.push(cur);
      }
      cur.s += ws ? ' ' : data[i];
      cur.right = q.right + sx;
    }
    return lines;
  };

  const textCase = (s, tt) => {
    if (tt === 'uppercase') return s.toUpperCase();
    if (tt === 'lowercase') return s.toLowerCase();
    return s;
  };

  const text = (node, el, cs) => {
    if (!node.data.trim()) return;
    const col = withAlpha(parseColor(cs.color), opac(el));
    if (!col) return;
    for (const l of textLines(node, clipFor(el))) {
      const collapsed = l.s.replace(/ +/g, ' ');
      const s = collapsed.trim();
      if (!s) continue;
      ops.push({
        t: 't',
        x: l.left,
        y: l.top + ascent(cs),
        s: textCase(s, cs.textTransform),
        lead: collapsed.length - collapsed.trimStart().length,
        ff: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
        fs: parseFloat(cs.fontSize),
        fw: cs.fontWeight,
        it: cs.fontStyle === 'italic',
        ls: cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) || 0,
        c: col,
      });
    }
  };
  return { text, fieldText };
}
