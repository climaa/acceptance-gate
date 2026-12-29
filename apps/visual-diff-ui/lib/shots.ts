import type { Bucket, Variant } from './summary';

/**
 * The three PNGs one variant can have, and the URL each is served from.
 *
 * `summary.json` records the numbers, never the files, so which shots exist is
 * derived here — from the producer's own rules, not from what a request happens
 * to answer. A frame pointed at a shot the run never wrote is a broken image
 * exactly where a reviewer went looking for evidence.
 */

export type ShotKind = 'baseline' | 'candidate' | 'diff';

/**
 * One shot, on the immutable route #275 serves it from.
 *
 * Never a data URI: a report id names one run's artifacts and a run never
 * writes twice, so the route answers `immutable` and the browser's cache does
 * the work — inlining the bytes would re-send every shot with every render of
 * the page they are already held for.
 */
export const shotUrl = (reportId: string, key: string, kind: ShotKind) =>
  `/api/shots/${encodeURIComponent(reportId)}/${encodeURIComponent(`${key}.${kind}.png`)}`;

/**
 * Whether the differ painted a diff for this pair.
 *
 * `comparePixels` writes one only when the pair failed its allowance — the
 * report inlines every diff it is given, and a run that emitted one per
 * matching variant would be megabytes of "still fine". The comparison is that
 * same rule, read back off the row.
 */
const painted = (variant: Variant) => variant.diffPixels > variant.allowedDiffPixels;

/** `added` is a story the baseline set never had — there is nothing behind it. */
const noBaseline = (bucket: Bucket) => bucket === 'added';

/** `removed` has no candidate left, and an `errored` capture produced no PNG. */
const noCandidate = (bucket: Bucket) => bucket === 'removed' || bucket === 'errored';

/**
 * Whether the differ had two shots to put against each other — the one
 * precondition for everything that sets one side against the other.
 *
 * Two kinds of caller ask it. Anything that quotes a pixel count: where no pair
 * was compared the row carries `compare.mjs`'s `NOTHING_COMPARED`, zeros meaning
 * "nothing was measured" rather than "measured, and identical". A missing count
 * and a count of zero are the same JSON and the opposite report, so `0 px differ
 * in the shared area` under a story with no baseline reports a clean shared area
 * that never existed. And anything that alternates or overlays the two sides: a
 * blink with one shot has nothing to alternate, a split has a divider over an
 * empty half.
 *
 * Asked of the bucket rather than of a built `ShotSources`, so a caller that has
 * only the variant need not mint URLs to find out. It is the same answer either
 * way — `shotSources` below decides both sides from these same two predicates.
 */
export const compared = (bucket: Bucket) => !noBaseline(bucket) && !noCandidate(bucket);

/** The three shots, `undefined` where the run wrote none. */
export type ShotSources = Record<ShotKind, string | undefined>;

/**
 * The shots this variant has, keyed by kind, `undefined` where the run wrote
 * none.
 *
 * A story that is only on one side has one shot and nothing to compare it to:
 * `added` never had a baseline, `removed` has no candidate left, and an
 * `errored` capture produced no PNG at all — which is why its row carries the
 * capture's own message instead of a picture.
 */
export function shotSources(reportId: string, variant: Variant): ShotSources {
  const at = (kind: ShotKind) => shotUrl(reportId, variant.key, kind);

  const baseline = noBaseline(variant.bucket) ? undefined : at('baseline');
  const candidate = noCandidate(variant.bucket) ? undefined : at('candidate');

  return {
    baseline,
    candidate,
    diff: baseline && candidate && painted(variant) ? at('diff') : undefined,
  };
}

/** A shot's size in pixels. */
export interface ShotSize {
  width: number;
  height: number;
}

/** `"1248×469 → 1248×429"`, as `compare.mjs`'s `formatSizeDelta` writes it. */
const SIZE_DELTA = /^(\d+)×(\d+) → (\d+)×(\d+)$/;

/**
 * The size of one of a variant's shots, read off its row before the PNG has
 * arrived, or `null` where the row does not say.
 *
 * So a frame can hold the shot's box while its bytes are still on their way: an
 * image with no size is 0×0 until it loads, and whatever is sized by it — the
 * comparison dialog takes its width from what it holds — grows, and moves, when
 * it lands.
 *
 * The row's `width`/`height` are the union of both sides (`compare.mjs`), which
 * is the diff's own size, and each side's when the two agree; when they do not,
 * `sizeDelta` names before and after in that order. Nothing is guessed: a row
 * whose delta does not read leaves the side unsized, as it was.
 */
export function shotSize(variant: Variant, kind: ShotKind): ShotSize | null {
  const { width, height, sizeDelta } = variant;
  if (!width || !height) return null;
  if (kind === 'diff' || sizeDelta === null) return { width, height };

  const sides = SIZE_DELTA.exec(sizeDelta);
  if (!sides) return null;

  const at = kind === 'baseline' ? 1 : 3;
  return { width: Number(sides[at]), height: Number(sides[at + 1]) };
}

/** The frame copy for a side the comparison never had. Pinned: the story is not
 *  in that capture set, which is a corpus fact rather than a pixel one. */
const NOT_ON_THIS_SIDE = 'not on this side';

/** …and for the diff. One side missing is not "no difference" — it is nothing
 *  to difference, and the differ paints no PNG for it. */
const NOTHING_TO_COMPARE = 'nothing to compare';

/** The capture itself failed, so there are no pixels to show. The row that
 *  frames it carries what the browser said instead. */
const NO_SHOT_CAPTURED = 'no shot captured';

/**
 * Why a frame is empty, in the reviewer's own words.
 *
 * An empty box reads as a shot that failed to load, and "this story is not on
 * that side", "the capture crashed" and "there was nothing to difference" are
 * three different reports. Both surfaces — the card's viewer and the modal —
 * say it the same way, from here.
 */
export function absentShotCopy(variant: Variant, kind: ShotKind): string {
  if (kind === 'diff') return NOTHING_TO_COMPARE;
  if (variant.bucket === 'errored') return NO_SHOT_CAPTURED;

  return NOT_ON_THIS_SIDE;
}

/** The set viewer's address for one label. */
export const setHref = (label: string) => `/set/${encodeURIComponent(label)}`;

/**
 * The sentence a set's screenshot is known by: the shot view's heading, its
 * `<title>` and its link preview, so the three never disagree — the rule
 * `comparisonTitle` keeps for a comparison. The set is part of it because the
 * same story at the same cell is a different screenshot in another set.
 */
export const shotTitle = (
  story: string,
  viewport: string,
  theme: string,
  label: string,
  locale?: string,
) => `${story} · ${cellName(viewport, theme, locale)} · ${label}`;

/**
 * A cell of the matrix as a reader names it: `desktop/dark`, and
 * `desktop/dark/es` for a story listed for the locale axis, whose two languages
 * would otherwise be two shots under one name.
 */
export const cellName = (viewport: string, theme: string, locale?: string) =>
  locale === undefined ? `${viewport}/${theme}` : `${viewport}/${theme}/${locale}`;

/**
 * One screenshot of a capture set, on the route that serves a set's own tree.
 *
 * Here rather than in lib/set-shots.ts for a boundary reason: that module reads
 * the filesystem and is server-only, while this one is a leaf with no `node:*`
 * import and is already pulled into client components. A URL builder living
 * beside the reader would drag `node:fs` across that line the first time a client
 * component wanted a link.
 */
export const setShotUrl = (label: string, file: string) =>
  `/api/sets/${encodeURIComponent(label)}/shots/${encodeURIComponent(file)}`;

/**
 * One screenshot of a set, opened beside a design board: the shot view.
 *
 * A board is carried only when someone picked one, the rule `comparisonHref`
 * keeps — so a link stays bare and opens on the board the tier lives on. A crop
 * of it is carried as `x,y,w,h` in the board's own pixels (lib/board-crop.ts),
 * and the overlay as the query lib/overlay-params.ts writes for it.
 */
export function shotViewHref(
  label: string,
  key: string,
  board?: string | null,
  crop?: string | null,
  overlay = '',
): string {
  const at = `${setHref(label)}/shot/${encodeURIComponent(key)}`;
  const params = new URLSearchParams();
  if (board) params.set('board', board);
  // Written by hand: a crop is digits and commas, which a query carries as they
  // are, and URLSearchParams would spell every comma %2C. An empty crop is
  // kept as `crop=`: it is the reader asking for the whole board, where no
  // crop at all opens on the story's tile.
  const query = [params.toString(), crop == null ? '' : `crop=${crop}`, overlay]
    .filter(Boolean)
    .join('&');

  return query === '' ? at : `${at}?${query}`;
}

const SHOT_VIEW_PATH = /^\/set\/([^/]+)\/shot\/([^/]+)$/;

/**
 * A shot view's pathname, split back into its set and its key — the one reading
 * of `shotViewHref`'s output, the way `parseComparisonPath` reads a comparison's.
 * Null for a pathname that is not one, and for a segment that will not decode.
 */
export function parseShotViewPath(
  pathname: string,
): { label: string; key: string } | null {
  const match = SHOT_VIEW_PATH.exec(pathname);
  if (!match?.[1] || !match[2]) return null;

  try {
    return { label: decodeURIComponent(match[1]), key: decodeURIComponent(match[2]) };
  } catch {
    return null;
  }
}
