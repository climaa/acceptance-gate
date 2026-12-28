// @ts-nocheck — a part of extractPage (../extract-page.mjs), which runs in the browser:
// it may close over nothing outside itself, and takes the parts it uses as arguments.
//
// An element's background and borders. A gradient that is no hatch is only reported.
export function createBoxes({ ops, frame, colours, hatch }) {
  const { sx, sy, clipFor, opac, clipRect } = frame;
  const { parseColor, withAlpha } = colours;
  const { stripes } = hatch;
  const box = (el, cs) => {
    const r = el.getBoundingClientRect();
    if (r.width < 0.01 || r.height < 0.01) return;
    const o = opac(el),
      c = clipFor(el.parentElement);
    const x = r.left + sx,
      y = r.top + sy;
    const rad = parseFloat(cs.borderTopLeftRadius) || 0;
    const bg = withAlpha(parseColor(cs.backgroundColor), o);
    const k = clipRect(x, y, r.width, r.height, c);
    if (!k) return;
    const full = k[2] === r.width && k[3] === r.height;
    if (bg)
      ops.push({
        t: 'r',
        x: k[0],
        y: k[1],
        w: k[2],
        h: k[3],
        rad: full ? Math.min(rad, r.height / 2, r.width / 2) : 0,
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
    if (uniform && rad > 0 && full) {
      const bw = sides[0].w;
      ops.push({
        t: 's',
        x: x + bw / 2,
        y: y + bw / 2,
        w: r.width - bw,
        h: r.height - bw,
        // Half of the stroke's own box at most, as the background's is half of its.
        rad: Math.max(0, Math.min(rad, r.width / 2, r.height / 2) - bw / 2),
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
  return { box };
}
