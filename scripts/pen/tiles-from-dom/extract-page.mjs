// @ts-nocheck — runs inside the browser through `page.evaluate`, so it is plain DOM code
// that Playwright serialises; it may close over nothing outside itself.
//
// Walks one rendered story and returns what it paints as flat drawing operations, in
// the captured screenshot's coordinates: the whole page for a full-page story, the
// capture target's box for any other. Every operation carries exactly one colour (`c`,
// `[r, g, b, a]`) so that the light and the dark render of a story can be paired one
// operation to the other, and each pair named by the design token whose light and
// dark values both match.
//
// What it draws: backgrounds and borders (a uniform border on a rounded box as one
// stroke, any other side as its own rectangle), every text node one line box at a
// time, SVG shapes in screen space, the hatch of a repeating 45° gradient, a select's
// chosen option and chevron, and a radio or checkbox. Pseudo-elements are swapped for
// real spans first so their boxes can be measured. An <img> and any other gradient are
// reported (`t: 'img'`, `t: 'g'`) rather than drawn.

/** @param {{ fullPage: boolean, target: string }} options */
export function extractPage({ fullPage, target }) {
  const ops = [];
  const root = document.querySelector(target) || document.body;
  // A modal renders through a portal into `document.body`, outside the capture
  // target, yet the screenshot shows it over the page: each element body holds
  // beside the target is walked after it, so it paints on top as it does on screen.
  // Storybook's own siblings (`#storybook-*`, `.sb-*`) and non-painting tags are not.
  const portals =
    !document.body || root === document.body
      ? []
      : [...document.body.children].filter(
          (el) =>
            el !== root &&
            !el.contains(root) &&
            !/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(el.tagName) &&
            !/^storybook-/.test(el.id) &&
            !/(^|\s)sb-/.test(el.className),
        );
  const layers = [root, ...portals];
  const hide = document.createElement('style');
  hide.textContent =
    '[data-pz-before]::before,[data-pz-after]::after{content:none!important}';
  const swaps = [];
  layers
    .flatMap((layer) => [...layer.querySelectorAll('*')])
    .forEach((el) => {
      if (el instanceof SVGElement) return;
      for (const p of ['before', 'after']) {
        const s = getComputedStyle(el, `::${p}`);
        if (
          !s.content ||
          s.content === 'none' ||
          s.content === 'normal' ||
          s.display === 'none'
        )
          continue;
        const span = document.createElement('span');
        for (const prop of s) span.style.setProperty(prop, s.getPropertyValue(prop));
        const lit = s.content.match(/^"(.*)"$/);
        if (lit)
          span.textContent = lit[1].replace(/\\([0-9a-f]{1,6}) ?/gi, (_, h) =>
            String.fromCodePoint(parseInt(h, 16)),
          );
        swaps.push([el, p, span]);
      }
    });
  for (const [el, p, span] of swaps) {
    el.setAttribute(`data-pz-${p}`, '');
    if (p === 'before') el.prepend(span);
    else el.append(span);
  }
  document.head.append(hide);
  const parseColor = (s) => {
    if (!s || s === 'transparent') return null;
    // `color-mix()` computes to `color(srgb r g b / a)`, its channels 0–1.
    const m = s.match(/rgba?\(([^)]+)\)/) || s.match(/color\(srgb ([^)]+)\)/);
    if (!m) return null;
    const p = m[1]
      .split(/[ ,/]+/)
      .filter(Boolean)
      .map(Number);
    const k = m[0].startsWith('color') ? 255 : 1;
    const a = p.length > 3 ? p[3] : 1;
    return a > 0.001
      ? [p[0] * k, p[1] * k, p[2] * k, a].map((v, i) => (i < 3 ? Math.round(v) : v))
      : null;
  };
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
  const rootBox = root.getBoundingClientRect();
  const sx = fullPage ? window.scrollX : -rootBox.left;
  const sy = fullPage ? window.scrollY : -rootBox.top;
  const clipOf = new Map();
  const inter = (a, b) => {
    if (!a) return b;
    if (!b) return a;
    const x0 = Math.max(a[0], b[0]),
      y0 = Math.max(a[1], b[1]);
    const x1 = Math.min(a[2], b[2]),
      y1 = Math.min(a[3], b[3]);
    return [x0, y0, Math.max(x0, x1), Math.max(y0, y1)];
  };
  const clipFor = (el) => {
    if (!el || el === document.documentElement) return null;
    if (clipOf.has(el)) return clipOf.get(el);
    let c = clipFor(el.parentElement);
    const cs = getComputedStyle(el);
    if (
      cs.overflowX !== 'visible' ||
      cs.overflowY !== 'visible' ||
      cs.clipPath !== 'none'
    ) {
      const r = el.getBoundingClientRect();
      c = inter(c, [r.left + sx, r.top + sy, r.right + sx, r.bottom + sy]);
    }
    clipOf.set(el, c);
    return c;
  };
  const opacityOf = new Map();
  const opac = (el) => {
    if (!el || el === document.documentElement) return 1;
    if (opacityOf.has(el)) return opacityOf.get(el);
    const v = Number(getComputedStyle(el).opacity) * opac(el.parentElement);
    opacityOf.set(el, v);
    return v;
  };
  const visible = (el, cs) =>
    cs.display !== 'none' && cs.visibility !== 'hidden' && opac(el) > 0.001;
  const clipRect = (x, y, w, h, c) => {
    if (!c) return [x, y, w, h];
    const x0 = Math.max(x, c[0]),
      y0 = Math.max(y, c[1]);
    const x1 = Math.min(x + w, c[2]),
      y1 = Math.min(y + h, c[3]);
    return x1 - x0 > 0.01 && y1 - y0 > 0.01 ? [x0, y0, x1 - x0, y1 - y0] : null;
  };
  const withAlpha = (c, o) => (c ? [c[0], c[1], c[2], c[3] * o] : null);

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
  const hexToRgb = (v) =>
    v.replace(
      /^#(..)(..)(..)$/,
      (_, r, g2, b) => `rgb(${parseInt(r, 16)},${parseInt(g2, 16)},${parseInt(b, 16)})`,
    );
  const tokenColour = (el, names, fallback) => {
    for (const name of names) {
      const v = getComputedStyle(el).getPropertyValue(name).trim();
      if (v) return parseColor(hexToRgb(v)) ?? fallback;
    }
    return fallback;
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
  // A field whose text is its own characters: a password's dots are not drawn.
  const TEXT_FIELD = /^(text|search|email|url|tel|number)$/;
  const control = (el, cs) => {
    const r = el.getBoundingClientRect();
    const x = r.left + sx,
      y = r.top + sy;
    if (el.tagName === 'SELECT') {
      const col = withAlpha(parseColor(cs.color), opac(el));
      fieldText(el.options[el.selectedIndex]?.text ?? '', x, y, r, cs, col);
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
    } else if (el.tagName === 'INPUT' && TEXT_FIELD.test(el.type)) {
      const shown = el.value || el.placeholder;
      if (!shown) return;
      const ink = el.value ? cs : getComputedStyle(el, '::placeholder');
      fieldText(shown, x, y, r, cs, withAlpha(parseColor(ink.color), opac(el)));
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
        rad: Math.max(0, rad - bw / 2),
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

  // The child nodes that render. A closed <details> renders its <summary> alone; the
  // rest keeps its boxes in the DOM, so walking it would draw the hidden content over
  // what follows.
  const rendered = (el) => {
    const nodes = [...el.childNodes];
    if (el.tagName !== 'DETAILS' || el.open) return nodes;
    return nodes.filter((ch) => ch.tagName === 'SUMMARY');
  };

  const walk = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return;
    if (el instanceof SVGElement) return walkSvg(el, cs);
    const vis = visible(el, cs);
    if (vis) box(el, cs);
    if (el.tagName === 'IMG' && vis) {
      const r = el.getBoundingClientRect();
      ops.push({
        t: 'img',
        x: r.left + sx,
        y: r.top + sy,
        w: r.width,
        h: r.height,
        src: el.currentSrc,
        c: [0, 0, 0, 0],
      });
    }
    if (
      (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') &&
      vis
    ) {
      control(el, cs);
    }
    for (const ch of rendered(el)) {
      if (ch.nodeType === 3) {
        if (vis) text(ch, el, cs);
      } else if (ch.nodeType === 1) walk(ch);
    }
  };
  layers.forEach(walk);
  const size = fullPage
    ? [document.documentElement.scrollWidth, document.documentElement.scrollHeight]
    : [rootBox.width, rootBox.height];
  return { ops, size };
}
