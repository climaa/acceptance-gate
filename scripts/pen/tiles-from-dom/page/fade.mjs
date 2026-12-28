// @ts-nocheck — a part of extractPage (../extract-page.mjs), which runs in the browser:
// it may close over nothing outside itself, and takes the parts it uses as arguments.
//
// An element with `opacity` below 1 is faded by the browser as one picture: its label
// is faded once against the page, not again against a background that already lets
// the page through. What it paints becomes one group operation (`t: 'o'`, its opacity
// `o`, its operations `ops`) whose contents keep only their own alpha; a single
// operation takes the opacity into its own colour instead.
export function createFade({ ops, frame, colours }) {
  const { sx, sy, isolate } = frame;
  const { withAlpha } = colours;
  const fold = (op, o) =>
    op.t === 'o' ? { ...op, o: op.o * o } : { ...op, c: withAlpha(op.c, o) };
  // The opacity `el` is faded with as a group, or null when it is opaque.
  const fadeOf = (el, cs) => (Number(cs.opacity) < 1 ? isolate(el) : null);
  // Gathers what `el` pushed since `start` into its group.
  const gather = (el, start, o) => {
    const inner = ops.splice(start);
    if (inner.length === 0) return;
    if (inner.length === 1) {
      ops.push(fold(inner[0], o));
      return;
    }
    const r = el.getBoundingClientRect();
    ops.push({
      t: 'o',
      x: r.left + sx,
      y: r.top + sy,
      w: r.width,
      h: r.height,
      o,
      ops: inner,
      c: null,
    });
  };
  return { fadeOf, gather };
}
