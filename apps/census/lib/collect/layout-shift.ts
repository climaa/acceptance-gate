/**
 * How census measures layout shift, and what it makes of the readings: the
 * conditions, the control pages' verdict, and one side's record per URL.
 *
 * The figure is a lab worst case. Every response that can arrive late is made to,
 * on purpose and in a fixed order, so two runs of one page read the same. The
 * conditions are the same for every repository: never a field of its config.
 * Nothing here opens a browser; scripts/layout-shift.mjs does.
 */
import {
  type Filed,
  GOOD,
  listedOn,
  type MeasuredSide,
  PAINT_GOOD,
} from '../layout-shift.ts';
import type {
  MeasuredUrl,
  Paint,
  ShiftRoute,
  ShiftSide,
  ShiftUrl,
  UnmeasuredUrl,
} from '../measurement.ts';
import { isAbsent, routeOf, type SidePages } from './route-urls.ts';

/** Milliseconds, unless the name says otherwise. */
export const CONDITIONS = {
  /** Data, fonts and images: after they are asked for, or after their turn comes. */
  delay: 500,
  /** What a server streams after the page's shell. Equal to `delay`, it raced the fonts. */
  lateHtml: 1000,
  /** Late HTML keeps this far behind the fonts. */
  htmlAfterFonts: 500,
  /** Nothing is released before the first paint, or it reads a false 0. Waited for at most this. */
  paintWait: 5000,
  /** A page that has loaded and painted nothing by now never will. */
  neverPaints: 10_000,
  /** Pixels between the top of the viewport and a late image's slot when it is released. */
  imageTop: 200,
  /** With no shift and no pending request for this long, the page is at rest. */
  quiet: 1000,
  /** The same after a late image: over a second, so two shifts never share a frame. */
  quietAfterImage: 1050,
  /** The least spent on each viewport of the scroll. */
  step: 600,
  /** One URL: this, and one second per viewport of its height, up to `urlMost`. */
  urlBase: 30_000,
  urlMost: 180_000,
  /** One app, its build included. */
  app: 13 * 60_000,
  /** A local server that does not take connections by now will not. */
  start: 60_000,
  /** What closing the browser, the proxies and a local server may take before SIGKILL. */
  cleanUp: 10_000,
  /** Browser contexts at a time. */
  contexts: 4,
} as const;

/** A first pass at this or more is read three times, and the highest kept. */
export const REPEAT_FROM = 0.05;
export const PASSES = 3;

export const VIEWPORT_NAMES = ['mobile', 'desktop'] as const;
export type ViewportName = (typeof VIEWPORT_NAMES)[number];

/** The time limits a run is held to; a test passes shorter ones. */
export type Limits = Record<'urlBase' | 'urlMost' | 'app' | 'start' | 'cleanUp', number>;

/** What one URL may take, by how tall the page is. */
export const urlLimit = (
  height: number,
  viewportHeight: number,
  { urlBase, urlMost }: Pick<Limits, 'urlBase' | 'urlMost'> = CONDITIONS,
) => Math.min(urlMost, urlBase + Math.ceil(height / viewportHeight) * 1000);

type Headers = Readonly<Record<string, string | string[] | undefined>>;

/**
 * Whether a server sends a page in pieces. A page is whole when it is marked as
 * prerendered (`x-nextjs-prerender`), nothing says a part is still to come
 * (`x-nextjs-postponed`), and it has an `etag`: a server cannot name the bytes of an
 * answer it has not finished. The mark alone is not enough. Vercel also puts it on a
 * page whose shell is held and whose rest is sent after. Any doubt reads as streamed,
 * which `cutAt` then answers from the markup.
 */
export const isStreamed = (headers: Headers) =>
  headers['x-nextjs-postponed'] !== undefined ||
  headers['x-nextjs-prerender'] === undefined ||
  headers.etag === undefined;

const SEGMENT = '<div hidden id="S:';
const BOOTSTRAP = 'id="_R_"';
const SCRIPT_END = '</script>';

/**
 * The byte a streamed page is cut at: right after the bootstrap script, when a
 * late segment follows it. Cut at the segment, the point moved between loads. With
 * no bootstrap before the segment the segment is all there is. -1: nothing is late.
 */
export function cutAt(html: Buffer): number {
  const segment = html.indexOf(SEGMENT);
  if (segment === -1) return -1;
  const bootstrap = html.indexOf(BOOTSTRAP);
  if (bootstrap === -1 || bootstrap > segment) return segment;
  return html.indexOf(SCRIPT_END, bootstrap) + SCRIPT_END.length;
}

/** An image still loading, as the page states it. Positions are the viewport's. */
export interface PageImage {
  url: string;
  /** The computed `width`, `height` and `aspect-ratio`, as text. */
  width: string;
  height: string;
  ratio: string;
  /** Absent: it has no box, so it can move nothing. */
  box?: { top: number; bottom: number; left: number; right: number };
}

/** What the page's images with one URL come to. */
export interface HeldImage {
  box: boolean;
  /** Every one of them has its space kept, so its arrival moves nothing. */
  reserved: boolean;
  inView: boolean;
  /** From the top of the page, in pixels: the highest of them. */
  top: number;
}

/**
 * The space is kept when the height is a length, or a ratio has a width to work
 * with: with the width left to the image, the ratio alone keeps nothing.
 */
export const reservesSize = ({
  width,
  height,
  ratio,
}: Pick<PageImage, 'width' | 'height' | 'ratio'>) =>
  /^[\d.]+[a-z]+$/.test(height) || (ratio.includes('/') && /\d/.test(width));

const inViewport = (box: NonNullable<PageImage['box']>, view: View) =>
  box.bottom >= 0 && box.top <= view.height && box.right >= 0 && box.left <= view.width;

export interface View {
  width: number;
  height: number;
  scrollY: number;
}

/** The loading images by URL. One URL may be drawn twice: the least favourable reading wins. */
export function imagesByUrl(
  images: readonly PageImage[],
  view: View,
): Map<string, HeldImage> {
  const byUrl = new Map<string, HeldImage>();
  for (const { url, box, ...size } of images) {
    const found = byUrl.get(url) ?? {
      box: false,
      reserved: true,
      inView: false,
      top: Infinity,
    };
    byUrl.set(
      url,
      box === undefined
        ? found
        : {
            box: true,
            reserved: found.reserved && reservesSize(size),
            inView: found.inView || inViewport(box, view),
            top: Math.min(found.top, box.top + view.scrollY),
          },
    );
  }
  return byUrl;
}

/** Whether an image waits its turn: it has a box and no space kept, so it will push. */
export const waitsItsTurn = (image: HeldImage | undefined): image is HeldImage =>
  image !== undefined && image.box && !image.reserved;

/** The next late image to place, from the top, of those above `end` once placed. */
export function nextToPlace(
  waiting: readonly string[],
  images: ReadonlyMap<string, HeldImage>,
  end: number,
): { url: string; top: number } | undefined {
  return waiting
    .flatMap((url) => {
      const image = images.get(url);
      return waitsItsTurn(image) ? [{ url, top: image.top - CONDITIONS.imageTop }] : [];
    })
    .filter(({ top }) => top < end)
    .sort((a, b) => a.top - b.top)[0];
}

/** A request the browser was not allowed to make. */
export interface Blocked {
  type: string;
  url: string;
}

/** What a page cannot lose and still be read: what it draws, and what it draws it with. */
const NEEDED = new Set(['image', 'font', 'fetch', 'xhr', 'stylesheet']);

/** Blocked and missed. A `.wasm` is code, as a script is: both are only logged. */
export const isMissed = ({ type, url }: Blocked) => {
  const { pathname } = new URL(url);
  return (
    NEEDED.has(type) && !pathname.startsWith('/_vercel/') && !pathname.endsWith('.wasm')
  );
};

/** The last HTML document the proxy passed on. */
export interface PageDocument {
  status: number;
  location?: string;
  /** Its HTML is the app's not-found page, whatever the status says. */
  notFound: boolean;
  /** It came compressed, so a streamed page could not be cut. */
  compressed: boolean;
}

/** Why a document cannot be read; undefined when it can. */
export function documentProblem(document: PageDocument | undefined): string | undefined {
  if (document === undefined) return 'did not answer';
  if (document.location !== undefined) return `redirects to ${document.location}`;
  if (document.status < 200 || document.status > 299)
    return `answered ${document.status}`;
  if (document.notFound) return 'answered with the not-found page';
  return document.compressed ? 'sent its HTML compressed' : undefined;
}

/** One load, once it has been scrolled through. */
export interface LoadFacts {
  asked: string;
  ended: string;
  /** How often the library called back. It starts at the first paint. */
  calls: number;
  /** Something was released before the first paint, so its shift was not counted. */
  tooSoon: boolean;
  /** Responses still held when the reading was taken. */
  held: readonly string[];
  /** What the page is drawn with that the server refused or did not finish sending. */
  failed: readonly string[];
  blocked: readonly Blocked[];
}

/** Why a load that ended gives no figure; undefined when it gives one. Never a 0 in its place. */
export function loadProblem(facts: LoadFacts): string | undefined {
  if (facts.ended !== facts.asked) return `redirects to ${facts.ended}`;
  if (facts.calls === 0) return 'never painted';
  if (facts.tooSoon)
    return `painted later than ${CONDITIONS.paintWait / 1000} s, after its late responses`;
  if (facts.held.length > 0) return `never released ${facts.held[0]}`;
  if (facts.failed.length > 0) return `did not finish ${facts.failed[0]}`;
  const missed = facts.blocked.find(isMissed);
  return missed && `needs ${missed.type} from ${new URL(missed.url).host}`;
}

/** One URL at one viewport, once: a figure, or the reason there is none. */
export type Load = {
  url: string;
  viewport: ViewportName;
  status?: number;
  /** The path or the route the server says it matched. */
  matched?: string;
} & (
  | { value: number; moved?: string; reason?: undefined }
  | {
      reason: string;
      value?: undefined;
      /** Left out on purpose (`localSkip`): this side's content is not the real one. */
      skipped?: true;
    }
);

type ReadLoad = Extract<Load, { value: number }>;
const wasRead = (load: Load): load is ReadLoad => load.value !== undefined;

/** Three decimals: the recorded value is the one that is judged, so it is rounded once, here. */
export const recorded = (value: number) => Math.round(value * 1000) / 1000;

/** The highest reading, unrounded; undefined when none was read. */
const highest = (loads: readonly Load[]): ReadLoad | undefined =>
  loads.filter(wasRead).sort((a, b) => b.value - a.value)[0];

function byUrl(loads: readonly Load[]): Map<string, Load[]> {
  const groups = new Map<string, Load[]>();
  for (const load of loads) groups.set(load.url, [...(groups.get(load.url) ?? []), load]);
  return groups;
}

const matchedBy = (loads: readonly Load[]) =>
  loads.find((load) => load.matched !== undefined)?.matched;

/** The URLs read again after the first pass: any at {@link REPEAT_FROM}, and each route's worst. */
export function toRepeat(first: readonly Load[], routes: readonly string[]): string[] {
  const worst = new Map<string, { url: string; value: number }>();
  const repeated = new Set<string>();
  for (const [url, loads] of byUrl(first)) {
    const value = highest(loads)?.value;
    if (value === undefined) continue;
    if (value >= REPEAT_FROM) repeated.add(url);
    const route = routeOf(url, routes, matchedBy(loads));
    if (route !== undefined && value > (worst.get(route)?.value ?? -1))
      worst.set(route, { url, value });
  }
  for (const { url } of worst.values()) repeated.add(url);
  return [...repeated];
}

/** One URL at one viewport in the clean load: its largest paint, or why there is none. */
export type PaintLoad = {
  url: string;
  viewport: ViewportName;
  status?: number;
  matched?: string;
} & (
  | { paint: number; largest?: string; reason?: undefined }
  | { reason: string; paint?: undefined }
);

type ReadPaint = Extract<PaintLoad, { paint: number }>;
const wasPainted = (load: PaintLoad): load is ReadPaint => load.paint !== undefined;

/** The URLs whose largest paint is read again: any over the first line at a viewport. */
export const paintToRepeat = (first: readonly PaintLoad[]): string[] => [
  ...new Set(
    first.filter((load) => wasPainted(load) && load.paint > PAINT_GOOD).map((l) => l.url),
  ),
];

/** The quickest reading: the machine can only slow a load down, never hurry it. */
const quickest = (loads: readonly PaintLoad[]): ReadPaint | undefined =>
  loads.filter(wasPainted).sort((a, b) => a.paint - b.paint)[0];

/** One URL's largest paint, from its clean loads; undefined when none was made. */
export function paintRecord(loads: readonly PaintLoad[]): Paint | undefined {
  if (loads.length === 0) return undefined;
  const at = (name: ViewportName) => loads.filter((load) => load.viewport === name);
  const mobile = quickest(at('mobile'));
  const desktop = quickest(at('desktop'));
  if (mobile === undefined || desktop === undefined) {
    const [failed] = at(mobile === undefined ? 'mobile' : 'desktop');
    return { state: 'unmeasured', reason: failed?.reason ?? NOT_LISTED };
  }
  const { largest } = desktop.paint > mobile.paint ? desktop : mobile;
  return {
    state: 'measured',
    mobile: Math.round(mobile.paint),
    desktop: Math.round(desktop.paint),
    ...(largest === undefined ? {} : { largest }),
  };
}

const NOT_LISTED = 'not asked for: only the other side lists it';
const NOT_ASKED = 'No known URL: neither the sitemap nor the config names one';

/**
 * One URL's record. A pass that failed might have read higher, so a figure within the
 * line needs every pass read, at both viewports; one over it stands, since another
 * pass could only raise it.
 */
function urlRecord(url: string, loads: readonly Load[]): MeasuredUrl | UnmeasuredUrl {
  const at = (name: ViewportName) => loads.filter((load) => load.viewport === name);
  const mobile = highest(at('mobile'));
  const desktop = highest(at('desktop'));
  if (mobile === undefined || desktop === undefined) {
    const [failed] = at(mobile === undefined ? 'mobile' : 'desktop');
    return { state: 'unmeasured', url, reason: failed?.reason ?? NOT_LISTED };
  }
  const worse = desktop.value > mobile.value ? desktop : mobile;
  const missed = loads.find((load) => !wasRead(load));
  if (missed?.reason !== undefined && recorded(worse.value) <= GOOD)
    return { state: 'unmeasured', url, reason: missed.reason };
  const { moved } = worse;
  return {
    state: 'measured',
    url,
    mobile: recorded(mobile.value),
    desktop: recorded(desktop.value),
    ...(moved === undefined ? {} : { moved }),
  };
}

/**
 * One side's record, as the measurement holds it: `urls` are all the known ones,
 * `routes` every route either side has, and `side` what this one says about
 * itself. A URL no route answers is kept apart, with its figures or its reason.
 * `paints` are the clean loads, each URL's kept beside its shift.
 */
export function shiftSide(
  loads: readonly Load[],
  {
    urls,
    routes,
    side,
  }: { urls: readonly string[]; routes: readonly string[]; side: SidePages },
  paints: readonly PaintLoad[] = [],
): ShiftSide {
  const groups = byUrl(loads);
  const paintOf = (url: string) => {
    const paint = paintRecord(paints.filter((load) => load.url === url));
    return paint === undefined ? {} : { paint };
  };
  const asked = new Map<string, ShiftUrl[]>();
  const unmatched: (MeasuredUrl | UnmeasuredUrl)[] = [];
  for (const url of urls) {
    const own = groups.get(url) ?? [];
    const route = routeOf(url, routes, matchedBy(own));
    const record = { ...urlRecord(url, own), ...paintOf(url) };
    if (route === undefined) {
      unmatched.push(record);
      continue;
    }
    const status = own.find((load) => load.status !== undefined)?.status;
    // A skipped route's sitemap lists made-up content, so it cannot say what is gone.
    const skipped = own.some((load) => load.value === undefined && load.skipped);
    const absent =
      record.state === 'unmeasured' && !skipped && isAbsent({ url, route, status }, side);
    asked.set(route, [
      ...(asked.get(route) ?? []),
      absent ? { state: 'absent', url } : record,
    ]);
  }
  const unasked = (side.routes ?? routes).filter((route) => !asked.has(route));
  return {
    state: 'measured',
    routes: [
      ...[...asked].map(([route, records]) => ({
        state: 'asked' as const,
        route,
        urls: records,
      })),
      ...unasked.map((route) => ({
        state: 'not-asked' as const,
        route,
        reason: NOT_ASKED,
      })),
    ].sort((a, b) => (a.route < b.route ? -1 : 1)),
    unmatched,
  };
}

type Unmatched = MeasuredSide['unmatched'][number];

/** A side from its addresses. A route of `side` left with none is one nobody lists. */
function refiled(side: MeasuredSide, filed: readonly Filed[]): MeasuredSide {
  const asked = new Map<string, ShiftUrl[]>();
  const unmatched: Unmatched[] = [];
  for (const { route, read } of filed) {
    if (route === undefined) unmatched.push(read);
    else asked.set(route, [...(asked.get(route) ?? []), read]);
  }
  const names = new Set([...side.routes.map((r) => r.route), ...asked.keys()]);
  const routes = [...names].sort().map((route): ShiftRoute => {
    const urls = asked.get(route);
    if (urls !== undefined) return { state: 'asked', route, urls };
    const known = side.routes.find((r) => r.route === route);
    return known?.state === 'not-asked'
      ? known
      : { state: 'not-asked', route, reason: NOT_ASKED };
  });
  return { state: 'measured', routes, unmatched };
}

/**
 * Production with an entry for each address only local lists. It was not asked for
 * one, so it is absent there when the published code or its sitemap says so, and
 * not measured otherwise. `routes` are the published commit's, none when that is
 * not known; `paths` are the config's, which say nothing about the sitemap.
 */
export function withLocalOnly(
  production: ShiftSide,
  local: ShiftSide | undefined,
  { routes, paths = [] }: { routes?: readonly string[]; paths?: readonly string[] },
): ShiftSide {
  if (production.state !== 'measured' || local?.state !== 'measured') return production;
  const own = listedOn(production);
  const known = new Set(own.map(({ read }) => read.url));
  const side = {
    ...(routes && { routes }),
    sitemap: [...known].filter((url) => !paths.includes(url)),
  };
  const missing = listedOn(local)
    .filter(({ read }) => !known.has(read.url) && read.state !== 'absent')
    .map(({ route, read: { url } }): Filed => {
      const read = { state: 'unmeasured' as const, url, reason: NOT_LISTED };
      if (route === undefined) return { read };
      return isAbsent({ url, route }, side)
        ? { route, read: { state: 'absent', url } }
        : { route, read };
    });
  return refiled(production, [...own, ...missing]);
}

/**
 * A side as it was read, without what `withLocalOnly` added to it: a reading that is
 * used again is given those of its own run.
 */
export const ownReading = (side: MeasuredSide): MeasuredSide =>
  refiled(
    side,
    listedOn(side).filter(
      ({ read }) =>
        read.state === 'measured' ||
        (read.state === 'unmeasured' && read.reason !== NOT_LISTED),
    ),
  );

/**
 * The sides without the addresses that are absent from every one that ran: a path
 * of the config that nothing answers any more. `gone` names them.
 */
export function withoutGone<Sides extends Record<string, ShiftSide | undefined>>(
  sides: Sides,
): { sides: Sides; gone: string[] } {
  const ran = Object.values(sides).filter((side) => side !== undefined);
  const absent = ran.map(
    (side) =>
      new Set(
        side.state === 'measured'
          ? listedOn(side).flatMap(({ read }) =>
              read.state === 'absent' ? [read.url] : [],
            )
          : [],
      ),
  );
  const gone = [...(absent[0] ?? [])].filter((url) => absent.every((a) => a.has(url)));
  if (gone.length === 0) return { sides, gone };
  const kept = Object.entries(sides).map(([name, side]) => [
    name,
    side?.state === 'measured'
      ? refiled(
          side,
          listedOn(side).filter(({ read }) => !gone.includes(read.url)),
        )
      : side,
  ]);
  return { sides: Object.fromEntries(kept) as Sides, gone };
}

/**
 * A side with its unmatched addresses filed under the route the previous
 * measurement had for them, while the app still has it. Only production says which
 * route it matched, so on a run where it does not answer, local's reading of such
 * an address would lose its route, and the gap would read as closed.
 */
export function withKnownRoutes(
  side: ShiftSide,
  previous: readonly (ShiftSide | undefined)[],
  routes: readonly string[],
): ShiftSide {
  if (side.state !== 'measured' || side.unmatched.length === 0) return side;
  const known = new Map(
    previous
      .flatMap((p) => (p?.state === 'measured' ? listedOn(p) : []))
      .flatMap(({ route, read }) =>
        route !== undefined && routes.includes(route) ? [[read.url, route]] : [],
      ),
  );
  return refiled(
    side,
    listedOn(side).map((filed) => {
      const route = filed.route ?? known.get(filed.read.url);
      return route === undefined ? filed : { route, read: filed.read };
    }),
  );
}

/**
 * The addresses a site answers with another path's page, and the route of each, as
 * its measured sides filed them; the last side to read an address wins. Only a host
 * that states what it matched can file one under a route that does not fit it, and
 * `next start` states nothing, so the local side is told.
 */
export function rewritesIn(
  sides: readonly (ShiftSide | undefined)[],
  routes: readonly string[],
): Record<string, string> {
  const filed = new Map(
    sides
      .flatMap((side) => (side?.state === 'measured' ? listedOn(side) : []))
      .flatMap(({ route, read }) =>
        route !== undefined && read.state === 'measured' ? [[read.url, route]] : [],
      ),
  );
  return Object.fromEntries(
    [...filed].filter(
      ([url, route]) => routes.includes(route) && routeOf(url, [route]) === undefined,
    ),
  );
}

/** Why nothing was measured when the machine has no browser, and what puts one there. */
export const NO_BROWSER = 'no browser installed';
export const INSTALL_BROWSER =
  'pnpm --filter @gate/visual-diff exec playwright install chromium';

/**
 * The control pages (fixtures/layout-shift/), each with the figure its boxes
 * come to by arithmetic. They are read before any site is: a measurer that reads
 * one wrong, or gives a figure to a page that has none, is not believed.
 */
export interface ControlPage {
  file: string;
  /** Absent: the page must come back with no figure. */
  expected?: Readonly<Record<ViewportName, number>>;
  /** Read again with its stylesheet held, so it paints after the fonts would have gone. */
  paintsLate?: boolean;
}

export const CONTROL_PAGES: readonly ControlPage[] = [
  {
    file: 'control.html',
    expected: { mobile: 0.168, desktop: 0.117 },
    paintsLate: true,
  },
  {
    file: 'late-font.html',
    expected: { mobile: 0.168, desktop: 0.117 },
    paintsLate: true,
  },
  {
    file: 'late-image.html',
    expected: { mobile: 0.181, desktop: 0.117 },
    paintsLate: true,
  },
  {
    file: 'late-image-disguised.html',
    expected: { mobile: 0.181, desktop: 0.117 },
  },
  { file: 'still.html', expected: { mobile: 0, desktop: 0 }, paintsLate: true },
  { file: 'hidden-image.html', expected: { mobile: 0, desktop: 0 }, paintsLate: true },
  { file: 'never-paints.html' },
  { file: 'no-such-page.html' },
];

/** How far a control page may read from its figure: a pixel or two, at either viewport. */
export const CONTROL_TOLERANCE = 0.002;

/** Milliseconds the stylesheet of a page that paints late is held. */
export const CONTROL_STYLES_HELD = 800;

/** The control pages read once more with nothing held, for their largest paint. */
export const PAINT_CONTROLS = ['control.html', 'never-paints.html'] as const;

/**
 * What is wrong with one clean reading of a control page: a page that paints is read
 * within the first line and names its element, and one that does not is refused.
 */
export function paintControlProblem(
  page: ControlPage,
  load: PaintLoad,
): string | undefined {
  const at = `${page.file} (${load.viewport}, clean)`;
  if (page.expected === undefined)
    return wasPainted(load) ? `${at} read ${load.paint} ms, not refused` : undefined;
  if (!wasPainted(load)) return `${at} was not read: ${load.reason}`;
  if (load.largest === undefined) return `${at} names no element`;
  return load.paint > PAINT_GOOD ? `${at} read ${Math.round(load.paint)} ms` : undefined;
}

/** What is wrong with one control reading; undefined when it is as it should be. */
export function controlProblem(page: ControlPage, load: Load): string | undefined {
  const at = `${page.file} (${load.viewport})`;
  if (page.expected === undefined)
    return wasRead(load) ? `${at} read ${recorded(load.value)}, not refused` : undefined;
  const expected = page.expected[load.viewport];
  if (!wasRead(load)) return `${at} was not read: ${load.reason}`;
  return Math.abs(load.value - expected) > CONTROL_TOLERANCE
    ? `${at} read ${recorded(load.value)}, not ${expected}`
    : undefined;
}
