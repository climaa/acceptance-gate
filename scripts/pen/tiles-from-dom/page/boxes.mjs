// @ts-nocheck — a part of extractPage (../extract-page.mjs), which runs in the browser:
// it may close over nothing outside itself, and takes the parts it uses as arguments.
//
// An element's background and borders. A gradient that is no hatch is only reported.
export function createBoxes({ ops, frame, colours, hatch }) {
  const { sx, sy, clipFor, opac, clipRect } = frame;
  const { parseColor, withAlpha } = colours;
  const { stripes } = hatch;

  // A stroke `sw` wide whose outer edge is `out` px outside the box (inside, if negative).
  const ring = (x, y, r, rad, out, sw, c) => {
    const g = out - sw / 2;
    ops.push({
      t: 's',
      x: x - g,
      y: y - g,
      w: r.width + 2 * g,
      h: r.height + 2 * g,
      rad: rad > 0 ? Math.max(0, Math.min(rad, r.width / 2, r.height / 2) + g) : 0,
      sw,
      c,
    });
  };

  // The box shadows that are rings: no offset and no blur, only a spread. An inset one
  // starts at the border's inner edge. Any other shadow is not drawn.
  const shadowRings = (cs, x, y, r, rad, o, borderWidth) => {
    for (const one of cs.boxShadow.split(/,(?![^(]*\))/)) {
      const m = one.match(/^\s*(.+?) 0px 0px 0px ([\d.]+)px( inset)?\s*$/);
      const c = m && withAlpha(parseColor(m[1]), o);
      const sw = m ? parseFloat(m[2]) : 0;
      if (c && sw > 0) ring(x, y, r, rad, m[3] ? -borderWidth : sw, sw, c);
    }
  };

  // The ring an `outline` draws, over everything its element holds.
  const outline = (el, cs) => {
    const sw = parseFloat(cs.outlineWidth) || 0;
    if (!/^(solid|auto)$/.test(cs.outlineStyle) || !sw) return;
    const r = el.getBoundingClientRect();
    const col = withAlpha(parseColor(cs.outlineColor), opac(el));
    const x = r.left + sx,
      y = r.top + sy;
    if (!col || !clipRect(x, y, r.width, r.height, clipFor(el.parentElement))) return;
    const rad = parseFloat(cs.borderTopLeftRadius) || 0;
    ring(x, y, r, rad, (parseFloat(cs.outlineOffset) || 0) + sw, sw, col);
  };

  // A rounded box its clip cuts, as a path: its corners in short chords, then the part
  // of that polygon inside the clip `k`.
  const cutRounded = (x, y, w, h, rad, k) => {
    const chords = 16;
    const corner = (cx, cy, from) =>
      Array.from({ length: chords + 1 }, (_, i) => {
        const a = from + (i / chords) * (Math.PI / 2);
        return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
      });
    // The part of polygon `pts` on the `sign` side of the line `axis` = `at`.
    const cut = (pts, axis, at, sign) => {
      const inside = (p) => sign * (p[axis] - at) >= 0;
      return pts.flatMap((p, i) => {
        const q = pts[(i + 1) % pts.length];
        const f = (at - p[axis]) / (q[axis] - p[axis]);
        const mid = [p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])];
        if (inside(p)) return inside(q) ? [p] : [p, mid];
        return inside(q) ? [mid] : [];
      });
    };
    let pts = [
      ...corner(x + w - rad, y + rad, -Math.PI / 2),
      ...corner(x + w - rad, y + h - rad, 0),
      ...corner(x + rad, y + h - rad, Math.PI / 2),
      ...corner(x + rad, y + rad, Math.PI),
    ];
    pts = cut(pts, 0, k[0], 1);
    pts = cut(pts, 0, k[0] + k[2], -1);
    pts = cut(pts, 1, k[1], 1);
    pts = cut(pts, 1, k[1] + k[3], -1);
    return `M${pts.map((p) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join('L')}Z`;
  };

  const box = (el, cs) => {
    const r = el.getBoundingClientRect();
    if (r.width < 0.01 || r.height < 0.01) return;
    const o = opac(el),
      c = clipFor(el.parentElement);
    const x = r.left + sx,
      y = r.top + sy;
    const rad = parseFloat(cs.borderTopLeftRadius) || 0;
    const fit = Math.min(rad, r.width / 2, r.height / 2);
    const bg = withAlpha(parseColor(cs.backgroundColor), o);
    const k = clipRect(x, y, r.width, r.height, c);
    if (!k) return;
    const full = k[2] === r.width && k[3] === r.height;
    if (bg && !full && rad > 0)
      ops.push({ t: 'p', d: cutRounded(x, y, r.width, r.height, fit, k), c: bg });
    else if (bg)
      ops.push({
        t: 'r',
        x: k[0],
        y: k[1],
        w: k[2],
        h: k[3],
        rad: full ? fit : 0,
        c: bg,
      });
    if (cs.backgroundImage.includes('repeating-linear-gradient'))
      stripes(cs.backgroundImage, x, y, r.width, r.height, o, c);
    else if (cs.backgroundImage.includes('gradient'))
      ops.push({
        t: 'g',
        x: k[0],
        y: k[1],
        w: k[2],
        h: k[3],
        img: cs.backgroundImage,
        c: [0, 0, 0, 0],
      });
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map((s) => ({
      w: cs[`border${s}Style`] === 'none' ? 0 : parseFloat(cs[`border${s}Width`]) || 0,
      c: withAlpha(parseColor(cs[`border${s}Color`]), o),
    }));
    const uniform = sides.every(
      (s) => s.w > 0 && s.c && s.w === sides[0].w && String(s.c) === String(sides[0].c),
    );
    if (full) shadowRings(cs, x, y, r, rad, o, sides[0].w);
    if (uniform && rad > 0 && full) {
      const bw = sides[0].w;
      ops.push({
        t: 's',
        x: x + bw / 2,
        y: y + bw / 2,
        w: r.width - bw,
        h: r.height - bw,
        // Half of the stroke's own box at most, as the background's is half of its.
        rad: Math.max(0, fit - bw / 2),
        sw: bw,
        c: sides[0].c,
      });
      return;
    }
    const [T, R, B, L] = sides;
    const edge = (s, ex, ey, ew, eh) => {
      if (!(s.w > 0 && s.c)) return;
      const e = clipRect(ex, ey, ew, eh, c);
      if (e) ops.push({ t: 'r', x: e[0], y: e[1], w: e[2], h: e[3], rad: 0, c: s.c });
    };
    edge(T, x, y, r.width, T.w);
    edge(B, x, y + r.height - B.w, r.width, B.w);
    edge(L, x, y + T.w, L.w, r.height - T.w - B.w);
    edge(R, x + r.width - R.w, y + T.w, R.w, r.height - T.w - B.w);
  };
  return { box, outline };
}
