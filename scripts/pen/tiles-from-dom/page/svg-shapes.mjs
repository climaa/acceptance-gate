// @ts-nocheck — a part of extractPage (../extract-page.mjs), which runs in the browser:
// it may close over nothing outside itself, and takes the parts it uses as arguments.
//
// The shapes and text of an inline SVG, in screen space.
export function createSvgShapes({ ops, frame, colours }) {
  const { sx, sy, opac, visible } = frame;
  const { parseColor, withAlpha } = colours;
  // The paint an SVG shape is drawn with, and its screen matrix as a point mapper.
  const svgPaint = (el, cs, m) => {
    const o = opac(el);
    const fill =
      cs.fill === 'none'
        ? null
        : withAlpha(parseColor(cs.fill), o * Number(cs.fillOpacity));
    const stroke =
      cs.stroke === 'none'
        ? null
        : withAlpha(parseColor(cs.stroke), o * Number(cs.strokeOpacity));
    const scale = Math.hypot(m.a, m.b);
    const sw =
      (parseFloat(cs.strokeWidth) || 0) *
      (cs.vectorEffect === 'non-scaling-stroke' ? 1 : scale);
    const P = (x, y) => [m.a * x + m.c * y + m.e + sx, m.b * x + m.d * y + m.f + sy];
    return { m, fill, stroke, scale, sw, P };
  };

  const svgText = (el, cs, { fill, scale, P }) => {
    if (!fill || !el.textContent.trim()) return;
    const p = el.getStartPositionOfChar(0);
    const y = P(p.x, p.y)[1];
    const x = el.getBoundingClientRect().left + sx;
    ops.push({
      t: 't',
      x,
      y,
      s: el.textContent.trim(),
      lead: 0,
      ff: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
      fs: parseFloat(cs.fontSize) * scale,
      fw: cs.fontWeight,
      it: cs.fontStyle === 'italic',
      ls: 0,
      c: fill,
      anchor: cs.textAnchor,
    });
  };

  const svgRect = (el, { m, fill, stroke, scale, sw, P }) => {
    const x = el.x.baseVal.value,
      y = el.y.baseVal.value,
      w = el.width.baseVal.value,
      h = el.height.baseVal.value;
    const [X, Y] = P(x, y);
    const rr = (el.rx.baseVal.value || 0) * scale;
    if (fill) ops.push({ t: 'r', x: X, y: Y, w: w * m.a, h: h * m.d, rad: rr, c: fill });
    if (stroke && sw)
      ops.push({ t: 's', x: X, y: Y, w: w * m.a, h: h * m.d, rad: rr, sw, c: stroke });
  };

  const svgEllipse = (el, tag, { m, fill, stroke, sw, P }) => {
    const cx = el.cx.baseVal.value,
      cy = el.cy.baseVal.value;
    const rx = tag === 'circle' ? el.r.baseVal.value : el.rx.baseVal.value;
    const ry = tag === 'circle' ? el.r.baseVal.value : el.ry.baseVal.value;
    const [X, Y] = P(cx, cy);
    if (fill) ops.push({ t: 'e', x: X, y: Y, rx: rx * m.a, ry: ry * m.d, c: fill });
    if (stroke && sw)
      ops.push({ t: 'es', x: X, y: Y, rx: rx * m.a, ry: ry * m.d, sw, c: stroke });
  };

  // A line, polyline or polygon as the path through its vertices.
  const vertexPath = (el, tag, P) => {
    const pts =
      tag === 'line'
        ? [
            [el.x1.baseVal.value, el.y1.baseVal.value],
            [el.x2.baseVal.value, el.y2.baseVal.value],
          ]
        : Array.from(el.points).map((p) => [p.x, p.y]);
    return (
      pts
        .map(
          (p, i) =>
            (i ? 'L' : 'M') +
            P(p[0], p[1])
              .map((v) => v.toFixed(2))
              .join(' '),
        )
        .join('') + (tag === 'polygon' ? 'Z' : '')
    );
  };

  // Any other shape sampled along its length; a jump between samples starts a new
  // subpath only when the source has more than one.
  const sampledPath = (el, len, { scale, P }) => {
    const raw = el.getAttribute('d') || '';
    const subpaths = raw.split(/(?=[Mm])/).length;
    const n = Math.min(4000, Math.max(16, Math.ceil(len / 1)));
    const step = (len / n) * scale * 3 + 2;
    const pts = [];
    let prev = null;
    for (let i = 0; i <= n; i += 1) {
      const p = el.getPointAtLength((len * i) / n);
      const q = P(p.x, p.y);
      const lift =
        i === 0 || (subpaths > 1 && Math.hypot(q[0] - prev[0], q[1] - prev[1]) > step);
      pts.push((lift ? 'M' : 'L') + q[0].toFixed(2) + ' ' + q[1].toFixed(2));
      prev = q;
    }
    return pts.join('') + (/[zZ]\s*$/.test(raw) && subpaths === 1 ? 'Z' : '');
  };

  const svgPath = (el, tag, cs, paint) => {
    if (typeof el.getTotalLength !== 'function') return;
    const len = el.getTotalLength();
    if (!(len > 0)) return;
    const vertices = tag === 'line' || tag === 'polyline' || tag === 'polygon';
    const d = vertices ? vertexPath(el, tag, paint.P) : sampledPath(el, len, paint);
    if (paint.fill) ops.push({ t: 'p', d, c: paint.fill });
    if (paint.stroke && paint.sw)
      ops.push({
        t: 'ps',
        d,
        sw: paint.sw,
        cap: cs.strokeLinecap,
        join: cs.strokeLinejoin,
        c: paint.stroke,
      });
  };

  const svgShape = (el) => {
    const cs = getComputedStyle(el);
    if (!visible(el, cs)) return;
    const m = el.getScreenCTM();
    if (!m) return;
    const paint = svgPaint(el, cs, m);
    const tag = el.tagName.toLowerCase();
    const axis = Math.abs(m.b) < 1e-6 && Math.abs(m.c) < 1e-6;
    if (tag === 'text') svgText(el, cs, paint);
    else if (tag === 'rect' && axis) svgRect(el, paint);
    else if ((tag === 'circle' || tag === 'ellipse') && axis) svgEllipse(el, tag, paint);
    else svgPath(el, tag, cs, paint);
  };

  const walkSvg = (el, cs) => {
    if (el.tagName.toLowerCase() !== 'svg' || !visible(el, cs)) return;
    el.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon,text').forEach(
      (s) => {
        if (!s.closest('defs,clipPath,mask,symbol')) svgShape(s);
      },
    );
  };
  return { walkSvg };
}
