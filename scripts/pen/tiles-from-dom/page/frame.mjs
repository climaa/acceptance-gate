// @ts-nocheck — a part of extractPage (../extract-page.mjs), which runs in the browser:
// it may close over nothing outside itself, and takes the parts it uses as arguments.
//
// Where and whether an element paints: the offset from the viewport to the screenshot
// (`sx`, `sy`), the clip and the opacity its ancestors leave it. An element `isolate`d
// is faded as one group (page/fade.mjs), so what it holds counts opacity from it.
export function createFrame({ root, fullPage }) {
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
  // The opacity `el` is faded with as a whole; from now on it counts as 1 for itself
  // and its descendants, which the group already fades.
  const isolate = (el) => {
    const o = opac(el);
    opacityOf.set(el, 1);
    return o;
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
  return { rootBox, sx, sy, clipFor, opac, isolate, visible, clipRect };
}
