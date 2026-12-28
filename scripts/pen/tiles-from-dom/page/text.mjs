// @ts-nocheck — a part of extractPage (../extract-page.mjs), which runs in the browser:
// it may close over nothing outside itself, and takes the parts it uses as arguments.
//
// Text: a node's characters one line box at a time, and what a form control shows,
// which no DOM node holds: a field's single line, a textarea's lines.
export function createText({ ops, frame, colours }) {
  const { sx, sy, clipFor, opac } = frame;
  const { parseColor, withAlpha } = colours;
  const fontOf = (cs) =>
    `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const ascentCache = new Map();
  const cv = document.createElement('canvas').getContext('2d');
  const ascent = (cs) => {
    const font = fontOf(cs);
    if (!ascentCache.has(font)) {
      cv.font = font;
      ascentCache.set(font, cv.measureText('Hg').fontBoundingBoxAscent);
    }
    return ascentCache.get(font);
  };
  const fieldOp = (s, x, y, cs, c) => ({
    t: 't',
    x,
    y,
    s,
    lead: 0,
    ff: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
    fs: parseFloat(cs.fontSize),
    fw: cs.fontWeight,
    it: false,
    ls: 0,
    c,
  });

  // One line of text a form control shows, centred in its box after its border and
  // padding: a select's chosen option, a text field's value or else its placeholder.
  const fieldText = (s, x, y, r, cs, c) => {
    cv.font = fontOf(cs);
    const mt = cv.measureText('Hg');
    const base =
      y +
      (r.height - mt.fontBoundingBoxAscent - mt.fontBoundingBoxDescent) / 2 +
      mt.fontBoundingBoxAscent;
    ops.push(
      fieldOp(
        s,
        x + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft),
        base,
        cs,
        c,
      ),
    );
  };

  // A word too wide for a line on its own, broken between characters as the browser
  // breaks it in a textarea.
  const breakWord = (word, width) => {
    const parts = [''];
    for (const ch of word) {
      const last = parts.length - 1;
      if (parts[last] && cv.measureText(parts[last] + ch).width > width) parts.push(ch);
      else parts[last] += ch;
    }
    return parts;
  };

  // One paragraph of a textarea in the lines its content box breaks it into.
  const wrap = (paragraph, width) => {
    const lines = [''];
    for (const word of paragraph.split(' ')) {
      const last = lines.length - 1;
      const joined = lines[last] ? `${lines[last]} ${word}` : word;
      if (cv.measureText(joined.trimEnd()).width <= width) lines[last] = joined;
      else if (cv.measureText(word).width <= width) lines.push(word);
      else {
        if (!lines[last]) lines.pop();
        lines.push(...breakWord(word, width));
      }
    }
    return lines;
  };

  const px = (v) => parseFloat(v) || 0;

  // What a textarea shows, from the top of its content box, one operation per line:
  // its value, or its placeholder while it is empty. A line below the box is not drawn.
  const areaText = (s, x, y, r, cs, c) => {
    cv.font = fontOf(cs);
    const mt = cv.measureText('Hg');
    const asc = mt.fontBoundingBoxAscent,
      desc = mt.fontBoundingBoxDescent;
    const lh = cs.lineHeight === 'normal' ? asc + desc : px(cs.lineHeight);
    const left = x + px(cs.borderLeftWidth) + px(cs.paddingLeft);
    const top = y + px(cs.borderTopWidth) + px(cs.paddingTop);
    const bottom = y + r.height - px(cs.borderBottomWidth) - px(cs.paddingBottom);
    const inset = left - x + px(cs.borderRightWidth) + px(cs.paddingRight);
    const lines = s.split('\n').flatMap((p) => wrap(p, r.width - inset));
    lines.forEach((line, i) => {
      const at = top + i * lh;
      if (line.trim() && at < bottom)
        ops.push(fieldOp(line.trimEnd(), left, at + (lh - asc - desc) / 2 + asc, cs, c));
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
  return { text, fieldText, areaText };
}
