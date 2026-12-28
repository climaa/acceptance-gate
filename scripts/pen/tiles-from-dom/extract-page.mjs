// @ts-nocheck — runs inside the browser through `page.evaluate`, so it is plain DOM code
// that Playwright serialises; it may close over nothing but the parts it is sent with.
//
// Walks one rendered story and returns what it paints as flat drawing operations, in
// the captured screenshot's coordinates: the whole page for a full-page story, the
// capture target's box for any other. Every operation carries exactly one colour (`c`,
// `[r, g, b, a]`) so that the light and the dark render of a story can be paired one
// operation to the other, and each pair named by the design token whose light and
// dark values both match.
//
// What it draws: backgrounds and borders (a uniform border on a rounded box as one
// stroke, its radius held to half its box as the background's is, any other side as
// its own rectangle; a rounded background its clip cuts as a path that keeps the
// corners the clip leaves), an `outline` after what its element holds, a `box-shadow`
// that is a ring (a spread with no offset and no blur; an `inset` one from the
// border's inner edge), every text node one line box at a time, a grapheme at a time
// so an emoji stays whole, a line `text-overflow: ellipsis` cuts ending in `…`, a
// `line-through` as a rectangle, a lone `tabular-nums` figure from where its ink
// starts, SVG shapes in screen space, the hatch of a repeating 45° gradient, a
// select's chosen option and, unless its `appearance` is `none`, its chevron, a text
// field's line where its `text-align` puts it, a textarea's lines, and a radio or
// checkbox. Any other shadow is not drawn. Pseudo-elements are swapped for real spans first so their
// boxes can be measured. An <img> and any other gradient are reported (`t: 'img'`,
// `t: 'g'`) rather than drawn.
//
// Siblings paint in CSS's order: a positioned one after the rest, by z-index. An
// element with `opacity` below 1 that paints more than one thing is one group
// (`t: 'o'`, page/fade.mjs), so it is faded once, as the browser fades it.
//
// Each kind of paint has its own module in page/, and makeSelfContained below sends
// them along: a new part is added to its list, or it is undefined in the browser.
import { createBoxes } from './page/boxes.mjs';
import { createColours } from './page/colours.mjs';
import { createControls } from './page/controls.mjs';
import { createFade } from './page/fade.mjs';
import { createFrame } from './page/frame.mjs';
import { createHatch } from './page/hatch.mjs';
import { materializePseudoElements } from './page/pseudo-elements.mjs';
import { createSvgShapes } from './page/svg-shapes.mjs';
import { createText } from './page/text.mjs';
import { makeSelfContained } from './self-contained.mjs';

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
  materializePseudoElements(layers);

  const colours = createColours();
  const frame = createFrame({ root, fullPage });
  const texts = createText({ ops, frame, colours });
  const hatch = createHatch({ ops, frame, colours });
  const { rootBox, sx, sy, visible } = frame;
  const { text } = texts;
  const { box, outline } = createBoxes({ ops, frame, colours, hatch });
  const { control } = createControls({ ops, frame, colours, texts });
  const { walkSvg } = createSvgShapes({ ops, frame, colours });
  const { fadeOf, gather } = createFade({ ops, frame, colours });

  // The child nodes that render. A closed <details> renders its <summary> alone; the
  // rest keeps its boxes in the DOM, so walking it would draw the hidden content over
  // what follows.
  const rendered = (el) => {
    const nodes = [...el.childNodes];
    if (el.tagName !== 'DETAILS' || el.open) return nodes;
    return nodes.filter((ch) => ch.tagName === 'SUMMARY');
  };

  // A positioned child paints after the others, as CSS orders them: one with a
  // negative z-index before them, the rest after, each by its z-index and then in
  // DOM order. An absolutely placed icon before a select is drawn on top of it.
  const placed = (ch) =>
    ch.nodeType === 1 &&
    /^(relative|absolute|fixed|sticky)$/.test(getComputedStyle(ch).position);
  const paintOrder = (nodes) => {
    const up = nodes
      .filter(placed)
      .map((ch, i) => ({ ch, z: parseInt(getComputedStyle(ch).zIndex, 10) || 0, i }))
      .sort((a, b) => a.z - b.z || a.i - b.i);
    const layer = (keep) => up.filter(({ z }) => keep(z)).map(({ ch }) => ch);
    return [
      ...layer((z) => z < 0),
      ...nodes.filter((ch) => !placed(ch)),
      ...layer((z) => z >= 0),
    ];
  };

  const paint = (el, cs) => {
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
    for (const ch of paintOrder(rendered(el))) {
      if (ch.nodeType === 3) {
        if (vis) text(ch, el, cs);
      } else if (ch.nodeType === 1) walk(ch);
    }
    if (vis) outline(el, cs);
  };

  const walk = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return;
    const start = ops.length;
    const o = fadeOf(el, cs);
    if (o !== null && o <= 0.001) return;
    if (el instanceof SVGElement) walkSvg(el, cs);
    else paint(el, cs);
    if (o !== null) gather(el, start, o);
  };
  layers.forEach(walk);
  const size = fullPage
    ? [document.documentElement.scrollWidth, document.documentElement.scrollHeight]
    : [rootBox.width, rootBox.height];
  return { ops, size };
}

makeSelfContained(extractPage, [
  createBoxes,
  createColours,
  createControls,
  createFade,
  createFrame,
  createHatch,
  createSvgShapes,
  createText,
  materializePseudoElements,
]);
