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
// stroke, any other side as its own rectangle), every text node one line box at a
// time, SVG shapes in screen space, the hatch of a repeating 45° gradient, a select's
// chosen option and chevron, and a radio or checkbox. Pseudo-elements are swapped for
// real spans first so their boxes can be measured. An <img> and any other gradient are
// reported (`t: 'img'`, `t: 'g'`) rather than drawn.
//
// Each kind of paint has its own module in page/, and makeSelfContained below sends
// them along: a new part is added to its list, or it is undefined in the browser.
import { createBoxes } from './page/boxes.mjs';
import { createColours } from './page/colours.mjs';
import { createControls } from './page/controls.mjs';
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
  const { box } = createBoxes({ ops, frame, colours, hatch });
  const { control } = createControls({ ops, frame, colours, texts });
  const { walkSvg } = createSvgShapes({ ops, frame, colours });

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

makeSelfContained(extractPage, [
  createBoxes,
  createColours,
  createControls,
  createFrame,
  createHatch,
  createSvgShapes,
  createText,
  materializePseudoElements,
]);
