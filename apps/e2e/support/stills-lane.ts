import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  darkBoxDrift,
  validateStills,
  type CalloutTarget,
  type Locale,
  type Product,
  type Still,
  type StillBox,
  type StillCallout,
  type StillRefusal,
  type StillsManifest,
  type Theme,
  type Tour,
} from '@gate/manual-kit';

/**
 * The `docs` lane's own logic, out of the Playwright spec so it can be tested
 * without a browser: what "settled" means, when a callout's target counts as
 * found, how far to scroll so a step's callouts are all in the still, where a
 * still's files go, and the one place the lane writes — after every check has
 * passed, or not at all.
 */

/** What the lane is asked to take, read from the environment `stills.mjs` sets. */
export interface LaneRequest {
  product: string;
  tour?: string;
  /** The directory holding `public/` and `content/`: the manual app, or `--out`. */
  outRoot: string;
  commit: string;
}

export class LaneError extends Error {
  override name = 'LaneError';
}

/** Reads the lane's request, refusing one that names no product, commit or output. */
export function readLaneRequest(
  env: Readonly<Record<string, string | undefined>>,
): LaneRequest {
  const missing = ['STILLS_PRODUCT', 'STILLS_OUT', 'STILLS_COMMIT'].filter(
    (name) => !env[name],
  );

  if (missing.length > 0) {
    throw new LaneError(
      `The docs lane is run by \`pnpm manual:stills\`, which sets ${missing.join(', ')}.`,
    );
  }

  return {
    product: env.STILLS_PRODUCT as string,
    ...(env.STILLS_TOUR ? { tour: env.STILLS_TOUR } : {}),
    outRoot: env.STILLS_OUT as string,
    commit: env.STILLS_COMMIT as string,
  };
}

/** The product the request names, and the tours of it the lane takes. */
export function selectTours(
  products: readonly Product[],
  request: Pick<LaneRequest, 'product' | 'tour'>,
): { product: Product; tours: readonly Tour[] } {
  const product = products.find((one) => one.slug === request.product);

  if (product === undefined) {
    const known = products.map((one) => one.slug).join(', ');
    throw new LaneError(`No product "${request.product}". Known: ${known}.`);
  }

  if (request.tour === undefined) return { product, tours: product.tours };

  const tour = product.tours.find((one) => one.slug === request.tour);

  if (tour === undefined) {
    const known = product.tours.map((one) => one.slug).join(', ');
    throw new LaneError(
      `No tour "${request.tour}" in "${product.slug}". Known: ${known}.`,
    );
  }

  return { product, tours: [tour] };
}

/** What the page says about itself before a still may be taken. */
export interface PageState {
  /** The address was answered below 400 and the page is at its path. */
  reached: boolean;
  /** The path of each fetch or XHR request the page sent and has had no answer to. */
  inFlight: string[];
  skeletons: number;
  busy: number;
  fontsReady: boolean;
  /** An element other than the body holds focus, and could draw its ring in the still. */
  focused: boolean;
}

/** Every way the page is not yet settled, empty when it is. */
export function settledProblems(state: PageState): string[] {
  return [
    ...(state.reached ? [] : ['the address was not reached']),
    ...(state.inFlight.length > 0
      ? [
          `${state.inFlight.length} request(s) still in flight: ${state.inFlight.join(', ')}`,
        ]
      : []),
    ...(state.skeletons > 0 ? [`${state.skeletons} skeleton(s) still drawn`] : []),
    ...(state.busy > 0 ? [`${state.busy} element(s) still aria-busy="true"`] : []),
    ...(state.fontsReady ? [] : ['the fonts are not loaded']),
    ...(state.focused ? ['an element still holds focus'] : []),
  ];
}

/** A callout target as a person reads it. */
export function targetLabel(target: CalloutTarget): string {
  return 'testId' in target
    ? `test id "${target.testId}"`
    : `${target.role} "${target.name}"${target.exact ? ' (exact)' : ''}`;
}

/** Why a callout's target cannot be measured, or nothing when it is found once. */
export function targetProblem(
  where: string,
  n: number,
  target: CalloutTarget,
  count: number,
): string | undefined {
  if (count === 1) return undefined;

  const found = count === 0 ? 'is not on the page' : `is on the page ${count} times`;

  return `${where}, callout ${n}: ${targetLabel(target)} ${found}.`;
}

/** The smallest box holding every box given. */
export function unionBox(boxes: readonly StillBox[]): StillBox {
  if (boxes.length === 0) throw new LaneError('A still with no callout has no box.');

  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));

  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * How much of a callout's box, from its top, must be in the still: its corner,
 * where the marker sits, with room for the marker below it (28 px across and its
 * ring). An element taller than the still is marked by its corner.
 */
export const CALLOUT_HEAD_PX = 32;

/** The part of the viewport the page's scrolling content shows, in viewport
 *  coordinates: the window's whole height, or a screen's body between a header
 *  and a tab bar that stay put. */
export interface StillArea {
  top: number;
  bottom: number;
  width: number;
}

/** The rows a callout's nearest scrolling ancestor shows, in viewport
 *  coordinates, and whether that ancestor is the window. */
export interface ScrollBounds {
  top: number;
  bottom: number;
  window: boolean;
}

/**
 * The area a step's callouts are brought into, and which of them scrolling it
 * moves. It is what the first callout inside a scrolling box shows — a dialog's
 * or a phone screen's body — or the window when none is; clamped to the
 * viewport. A callout outside that box, such as a dialog's footer, stays put
 * while the box scrolls, so it takes no part in the scroll and is cut to the
 * viewport instead.
 */
export function stillArea(
  bounds: readonly ScrollBounds[],
  viewport: { width: number; height: number },
): { area: StillArea; moves: boolean[] } {
  const scroller = bounds.find((bound) => !bound.window);
  const area = {
    top: Math.max(0, scroller?.top ?? 0),
    bottom: Math.min(viewport.height, scroller?.bottom ?? viewport.height),
    width: viewport.width,
  };
  const moves = bounds.map((bound) =>
    scroller === undefined
      ? bound.window
      : !bound.window && bound.top === scroller.top && bound.bottom === scroller.bottom,
  );

  return { area, moves };
}

/**
 * How a step's callouts are brought into `area`: left where they are when they
 * already show whole, or when none is in the scrolling box; the lowest scrolled into view when together they fit;
 * otherwise — a day's grid, a phone's whole day — the content scrolled `by` just
 * far enough that every callout's corner, where its marker sits, is in the area,
 * each box then cut to it (`clipBox`). Undefined when the corners do not fit
 * together.
 */
export type StillScroll =
  { scroll: 'none' } | { scroll: 'lowest' } | { scroll: 'by'; by: number };

export function stillScroll(
  boxes: readonly StillBox[],
  area: StillArea,
): StillScroll | undefined {
  if (boxes.length === 0) return { scroll: 'none' };

  const union = unionBox(boxes);

  if (union.height <= area.bottom - area.top) {
    const shown = union.y >= area.top && union.y + union.height <= area.bottom;
    return { scroll: shown ? 'none' : 'lowest' };
  }

  const heads = unionBox(
    boxes.map((box) => ({ ...box, height: Math.min(box.height, CALLOUT_HEAD_PX) })),
  );
  const by = Math.max(0, Math.ceil(heads.y + heads.height - area.bottom));

  return heads.y - by >= area.top ? { scroll: 'by', by } : undefined;
}

/**
 * A box cut to the part of it the area shows, as the manifest records a
 * callout on an element taller than the still: the marker stays on its corner
 * and the outline round what the reader can see.
 */
export function clipBox(box: StillBox, area: StillArea): StillBox {
  const left = Math.max(box.x, 0);
  const top = Math.max(box.y, area.top);
  const right = Math.min(box.x + box.width, area.width);
  const bottom = Math.min(box.y + box.height, area.bottom);

  return roundBox({ x: left, y: top, width: right - left, height: bottom - top });
}

/** The columns, in viewport coordinates, an ancestor that clips sideways shows. */
export interface ShownColumns {
  left: number;
  right: number;
}

/**
 * A box cut to the columns every ancestor that clips it sideways shows: an
 * element wider than its scrolling container — a table in a card — is
 * outlined where the reader sees it, never past the card's edge. An element
 * no ancestor shows a column of keeps its corner, with no width.
 */
export function shownBox(box: StillBox, columns: readonly ShownColumns[]): StillBox {
  const left = Math.max(box.x, ...columns.map((column) => column.left));
  const right = Math.min(box.x + box.width, ...columns.map((column) => column.right));

  return roundBox({ ...box, x: left, width: Math.max(0, right - left) });
}

/** A box rounded to hundredths of a CSS pixel, as the manifest keeps it. */
export function roundBox(box: StillBox): StillBox {
  const round = (value: number) => Math.round(value * 100) / 100;

  return {
    x: round(box.x),
    y: round(box.y),
    width: round(box.width),
    height: round(box.height),
  };
}

/**
 * A still's public path: `/stills/<product>/<tour>/<n>-<theme>.webp`, with
 * `-<locale>` before the theme where the product publishes more than one.
 */
export function stillFile(
  product: Pick<Product, 'slug' | 'locales'>,
  tour: Pick<Tour, 'slug'>,
  stepIndex: number,
  locale: Locale,
  theme: Theme,
): string {
  const tag = product.locales.length > 1 ? `-${locale}` : '';

  return `/stills/${product.slug}/${tour.slug}/${stepIndex + 1}${tag}-${theme}.webp`;
}

/** One still the lane took: its manifest entry, its boxes in dark, and both images. */
export interface Taken {
  still: Still;
  dark: readonly StillCallout[];
  images: Record<Theme, Buffer>;
}

/**
 * The stills to write: those just taken, and those already in the product's
 * manifest for tours this run did not take, so `--tour` replaces one tour and
 * keeps the rest.
 */
export function mergeStills(
  existing: StillsManifest | undefined,
  taken: readonly Still[],
  tours: readonly Pick<Tour, 'slug'>[],
): Still[] {
  const retaken = new Set(tours.map((tour) => tour.slug));
  const kept = (existing?.stills ?? []).filter(
    (still) => !retaken.has(still.id.slice(0, still.id.lastIndexOf('/'))),
  );

  return [...kept, ...taken];
}

/** §5.3's validator over the whole manifest, and each still's dark boxes against its light ones. */
export function laneRefusals(
  product: Product,
  manifest: StillsManifest,
  taken: readonly Taken[],
  budgetBytes: number,
): StillRefusal[] {
  return [
    ...validateStills(product, manifest, budgetBytes),
    ...taken.flatMap(({ still, dark }) => darkBoxDrift(still, dark)),
  ];
}

const manifestPath = (outRoot: string, product: string) =>
  join(outRoot, 'content', 'stills', `${product}.json`);

/** The product's manifest as the output directory already holds it, if it does. */
export function readManifest(
  outRoot: string,
  product: string,
): StillsManifest | undefined {
  const path = manifestPath(outRoot, product);

  return existsSync(path)
    ? (JSON.parse(readFileSync(path, 'utf8')) as StillsManifest)
    : undefined;
}

/**
 * Writes the images and the manifest under `outRoot`, and returns the paths it
 * wrote. With any refusal it writes nothing and throws, naming each one: a
 * manifest that fails §5.3 never reaches the tree, and neither do its images.
 */
export function writeLane(
  outRoot: string,
  manifest: StillsManifest,
  taken: readonly Taken[],
  refusals: readonly StillRefusal[],
): string[] {
  if (refusals.length > 0) {
    const lines = refusals.map((refusal) => `  ${refusal.message}`).join('\n');
    throw new LaneError(`Refused, nothing written:\n${lines}`);
  }

  const written = taken.flatMap(({ still, images }) =>
    (['light', 'dark'] as const).map((theme) => {
      const path = join(outRoot, 'public', still.files[theme]);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, images[theme]);

      return path;
    }),
  );
  const path = manifestPath(outRoot, manifest.product);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);

  return [...written, path];
}

/** The line the lane prints for one still: id, bytes light / dark, callouts found. */
export function stillLine(still: Still): string {
  return `${still.id} (${still.locale})  light ${still.bytes.light} B  dark ${still.bytes.dark} B  callouts ${still.callouts.length}`;
}

/** The line under them: the total, and the largest file against the per-file budget. */
export function totalLine(stills: readonly Still[], budgetBytes: number): string {
  const sizes = stills.flatMap((still) => [still.bytes.light, still.bytes.dark]);
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const largest = sizes.length === 0 ? 0 : Math.max(...sizes);

  return `${stills.length} still(s), ${sizes.length} files, ${total} B in all; largest ${largest} B against a budget of ${budgetBytes} B per file`;
}
