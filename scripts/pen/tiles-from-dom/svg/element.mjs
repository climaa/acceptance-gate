// @ts-check
//
// One drawing operation as the SVG element Pen imports.

/** @typedef {import('./pair-themes.mjs').Op} Op */

const n2 = (v) => +(v ?? 0).toFixed(2);
/** @param {string} s */
const esc = (s) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** One operation as an SVG element.
 *  @param {Op} o @param {string} colour @param {number} alpha */
export function element(o, colour, alpha) {
  const fo = alpha < 0.999 ? ` fill-opacity="${+alpha.toFixed(3)}"` : '';
  const so = alpha < 0.999 ? ` stroke-opacity="${+alpha.toFixed(3)}"` : '';
  const box = `x="${n2(o.x)}" y="${n2(o.y)}" width="${n2(o.w)}" height="${n2(o.h)}"${o.rad ? ` rx="${n2(o.rad)}"` : ''}`;
  const oval = `cx="${n2(o.x)}" cy="${n2(o.y)}" rx="${n2(o.rx)}" ry="${n2(o.ry)}"`;
  const stroke = `fill="none" stroke="${colour}" stroke-width="${n2(o.sw)}"${so}`;
  switch (o.t) {
    case 'r':
      return `<rect ${box} fill="${colour}"${fo}/>`;
    case 's':
      return `<rect ${box} ${stroke}/>`;
    case 'e':
      return `<ellipse ${oval} fill="${colour}"${fo}/>`;
    case 'es':
      return `<ellipse ${oval} ${stroke}/>`;
    case 'p':
      return `<path d="${o.d}" fill="${colour}"${fo}/>`;
    case 'ps':
      return `<path d="${o.d}" ${stroke} stroke-linecap="${o.cap}" stroke-linejoin="${o.join}"/>`;
    case 't':
      return (
        `<text x="${n2(o.x)}" y="${n2(o.y)}" font-family="${esc(o.ff ?? '')}" font-size="${n2(o.fs)}"` +
        ` font-weight="${o.fw}"${o.ls ? ` letter-spacing="${o.ls}"` : ''}${o.it ? ' font-style="italic"' : ''}` +
        ` fill="${colour}"${fo} xml:space="preserve">${esc(o.s ?? '')}</text>`
      );
    default:
      throw new Error(`no SVG element for operation "${o.t}"`);
  }
}
