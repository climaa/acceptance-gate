// @ts-nocheck — a part of extractPage (../extract-page.mjs), which runs in the browser:
// it may close over nothing outside itself, and takes the parts it uses as arguments.
//
// Colours as `[r, g, b, a]`, from what `getComputedStyle` reports and from the page's
// design tokens.
export function createColours() {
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
  const withAlpha = (c, o) => (c ? [c[0], c[1], c[2], c[3] * o] : null);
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
  return { parseColor, withAlpha, tokenColour };
}
