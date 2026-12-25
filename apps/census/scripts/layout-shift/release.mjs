// When each late response is let go (lib/collect/layout-shift.ts, CONDITIONS).
// The proxy asks and waits; the page's poller says what is drawn and what is in
// view. Fonts go together, late HTML goes after them, an image whose space is kept
// goes freely, and one that will push the page waits for `place`.
import { CONDITIONS, waitsItsTurn } from '../../lib/collect/layout-shift.ts';

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Looks at the page before an image with no box is taken for one that never gets it. */
const LOOKS = 2;

/**
 * @param {{ styles?: number }} options `styles` holds the stylesheets, so a page
 *   paints late: the self-check's way of proving nothing goes before the paint.
 */
export function createRelease({ styles = 0 } = {}) {
  let looks = 0;
  let images = new Map();
  let placed;
  let fonts;
  let fontsAt = 0;
  let paint;
  const painted = new Promise((done) => (paint = done));
  let tooSoon = false;
  const firstPaint = async () => {
    await Promise.race([painted, sleep(CONDITIONS.paintWait)]);
    tooSoon ||= looks === 0;
  };
  /** URL → the loads waiting for it and the look each began at. */
  const waiting = new Map();
  /** URLs held by the proxy, until their bytes go out. */
  const held = new Set();

  const mayGo = (url, since) => {
    const image = images.get(url);
    if (waitsItsTurn(image)) return url === placed;
    return image?.box === true || looks - since >= LOOKS;
  };

  const letGo = () => {
    for (const [url, { since, loads }] of waiting) {
      if (!mayGo(url, since)) continue;
      waiting.delete(url);
      setTimeout(() => loads.forEach((done) => done()), CONDITIONS.delay);
    }
  };

  return {
    data: () => sleep(CONDITIONS.delay),
    style: () => sleep(styles),
    font() {
      fonts ??= sleep(CONDITIONS.delay)
        .then(firstPaint)
        .then(() => {
          fontsAt = Date.now();
        });
      return fonts;
    },
    async html() {
      await sleep(CONDITIONS.lateHtml);
      await firstPaint();
      if (fonts === undefined) return;
      await fonts;
      await sleep(Math.max(0, fontsAt + CONDITIONS.htmlAfterFonts - Date.now()));
    },
    async image(url) {
      held.add(url);
      const entry = waiting.get(url) ?? { since: looks, loads: [] };
      waiting.set(url, entry);
      await new Promise((done) => entry.loads.push(done));
      held.delete(url);
    },
    /** The page has painted, and these are its loading images by URL. */
    look(current) {
      looks += 1;
      paint();
      images = current;
      letGo();
    },
    /** This late image's slot is where it is released. */
    place(url) {
      placed = url;
    },
    looks: () => looks,
    /** Something was let go before the page had painted, so its shift was not counted. */
    wentTooSoon: () => tooSoon,
    images: () => images,
    waiting: () => [...waiting.keys()],
    isHeld: (url) => held.has(url),
    held: () => [...held],
  };
}

/**
 * A release that holds nothing: what the clean load is read through, where the page's
 * largest paint is timed as its responses come.
 */
export function createFreeRelease() {
  const now = async () => undefined;
  return {
    data: now,
    style: now,
    font: now,
    html: now,
    image: now,
    look: () => undefined,
    place: () => undefined,
    looks: () => 0,
    wentTooSoon: () => false,
    images: () => new Map(),
    waiting: () => [],
    isHeld: () => false,
    held: () => [],
  };
}
