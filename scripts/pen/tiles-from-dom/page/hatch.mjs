// @ts-nocheck — a part of extractPage (../extract-page.mjs), which runs in the browser:
// it may close over nothing outside itself, and takes the parts it uses as arguments.
//
// The hatch of a repeating 45° gradient: its second colour as one rectangle and the
// bands of its first as one path, cut to the box.
export function createHatch({ ops, frame, colours }) {
  const { clipRect } = frame;
  const { parseColor, withAlpha } = colours;

  const clipPoly = (poly, [x0, y0, x1, y1]) => {
    const edges = [
      [
        (p) => p[0] >= x0,
        (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])],
      ],
      [
        (p) => p[0] <= x1,
        (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])],
      ],
      [
        (p) => p[1] >= y0,
        (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0],
      ],
      [
        (p) => p[1] <= y1,
        (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1],
      ],
    ];
    for (const [inside, cut] of edges) {
      const out = [];
      poly.forEach((p, i) => {
        const q = poly[(i + poly.length - 1) % poly.length];
        if (inside(p)) {
          if (!inside(q)) out.push(cut(q, p));
          out.push(p);
        } else if (inside(q)) out.push(cut(q, p));
      });
      poly = out;
      if (!poly.length) break;
    }
    return poly;
  };
  const stripes = (img, x, y, w, h, o, c) => {
    const stops = [...img.matchAll(/(rgba?\([^)]+\))\s+([\d.]+)(px|%)/g)].map((m) => ({
      c: withAlpha(parseColor(m[1]), o),
      v: +m[2],
      u: m[3],
    }));
    const k = clipRect(x, y, w, h, c);
    if (!k || stops.length < 4) return;
    const L = (w + h) / Math.SQRT2;
    const at = (st) => (st.u === '%' ? (st.v / 100) * L : st.v);
    const cols = stops.map((st) => st.c);
    const band = at(stops[1]),
      period = at(stops[3]);
    const g = [Math.SQRT1_2, -Math.SQRT1_2],
      n = [Math.SQRT1_2, Math.SQRT1_2];
    const start = [x, y + h];
    ops.push({ t: 'r', x: k[0], y: k[1], w: k[2], h: k[3], rad: 0, c: cols[2] });
    const box4 = [k[0], k[1], k[0] + k[2], k[1] + k[3]];
    const segs = [];
    for (let t = 0; t < L + period; t += period) {
      const a = [start[0] + g[0] * t, start[1] + g[1] * t],
        b = [start[0] + g[0] * (t + band), start[1] + g[1] * (t + band)];
      const ext = L * 2;
      const poly = clipPoly(
        [
          [a[0] - n[0] * ext, a[1] - n[1] * ext],
          [a[0] + n[0] * ext, a[1] + n[1] * ext],
          [b[0] + n[0] * ext, b[1] + n[1] * ext],
          [b[0] - n[0] * ext, b[1] - n[1] * ext],
        ],
        box4,
      );
      if (poly.length > 2)
        segs.push(
          'M' + poly.map((p) => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L') + 'Z',
        );
    }
    if (segs.length) ops.push({ t: 'p', d: segs.join(''), c: cols[0] });
  };
  return { stripes };
}
