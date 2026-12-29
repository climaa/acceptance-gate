/**
 * `/[workspace]`, as plain data: one workspace of the measurement, detailed. The
 * home summarises; this page details. Pure, like the home's view models: every
 * figure is read off the committed measurement and the components only draw it.
 */
import { notRunScenarios } from './gaps.ts';
import { slowUrls } from './paint.ts';
import type { IcicleNode, IcicleTone, MeterHue, StatTileState } from '@gate/ui-extend';

import { boardComplete } from './board-checks.ts';
import { isCore, servesChildren } from './core-packages.ts';
import { visualPercent } from './assemble.ts';
import { visualShare } from './figures.ts';
import { FEATURE_MAP, type FeatureMap } from './features.ts';
import { mismatched, TILE_BANDS, TILE_MISMATCH, tileBands } from './collect/tiles.ts';
import { gapAnchor } from './filter.ts';
import {
  coveragePrompt,
  crapPrompt,
  gapPrompt,
  maintainabilityPrompt,
} from './gap-prompt.ts';
import { openUrls } from './layout-shift.ts';
import { layoutShiftView, type LayoutShiftView } from './layout-shift-view.ts';
import { blobHref } from './links.ts';
import { pageMetadataView, type PageMetadataView } from './page-metadata-view.ts';
import {
  type BoardRow,
  DIMENSIONS,
  type Dimension,
  type FileValue,
  type GapKind,
  type InventoryItem,
  type Measurement,
  type Workspace,
} from './measurement.ts';
import { healthSource, kilo, penaltyLabel } from './overview.ts';
import {
  type AcceptedView,
  acceptedViews,
  type TargetView,
  targetViews,
} from './targets.ts';
import { workspaceLeaf, workspaceSlug } from './workspace-address.ts';
import { gapCard, isVitals } from './workspace-sections.ts';
import { type WorkspaceStates, workspaceStatesOf } from './workspace-states.ts';

export { workspaceHref, workspaceParams, workspaceSlug } from './workspace-address.ts';
import { DIMENSION_LABEL } from './trend.ts';
import { holds } from './workspace-path.ts';
import { ALL, type FilterOption, INCOMPLETE, type InventoryRow } from './inventory.ts';
import { plural } from './words.ts';

/** The complexity ceiling the Health figure counts against (`scripts/complexity-gate.mjs`). */
const CEILING = 20;
/**
 * Storybook's app page. `/` answers a 307 to the welcome docs page that drops the
 * query, so a `?path=` on it never lands: every deep link goes through `index.html`.
 */
const STORYBOOK = 'https://storybook.carloslima.dev/index.html';
/**
 * The baselines in the visual-diff console, through census's own redirect
 * (`app/api/visual-diff/[...path]/route.ts`), under `/api` so no
 * workspace's address can ever take it: the page is built ahead of time, and the
 * console it pairs with is only known when the link is followed.
 */
const SET_VIEWER = '/api/visual-diff/set/baselines';
const FILES_SHOWN = 12;
/** The tile distances the workspace page lists: the farthest, as the board draws them. */
const TILES_SHOWN = 5;

type Code = Workspace['dimensions']['code'];
type MeasuredCode = Extract<Code, { state: 'measured' }>;

export interface TileView {
  label: string;
  value: string;
  detail: string;
  state: StatTileState;
  meter?: { label: string; value: number | null; floor?: number; hue: MeterHue };
}

export interface LegendItem {
  label: string;
  tone: IcicleTone;
}

export type CodeSection =
  | { state: 'measured'; files: number; legend: LegendItem[]; root: IcicleNode }
  | { state: 'unmeasured' | 'not-applicable'; title: string; reason: string };

export type FileViewKey = 'crap' | 'coverage' | 'maintainability';

export interface FileView {
  value: FileViewKey;
  label: string;
  legend: LegendItem[];
  root: IcicleNode;
}

export interface HealthSection {
  title: string;
  caption: string;
  /** fallow's score and grade; absent for a Python workspace, which has none. */
  score?: number;
  grade?: string;
  /** The functions over the ceiling: the headline where no score was measured. */
  overCeiling: number;
  source: string;
  /** Empty when the measurement recorded none. */
  penalties: { name: string; points: number }[];
  /** The files drawn by CRAP, coverage and maintainability; empty where coverage is unmeasured. */
  views: FileView[];
  note: string;
  targets: TargetView[];
  accepted: AcceptedView[];
}

/** A file's figure on one of the health lenses, toned as the icicle paints it. */
export interface FileFigure {
  value: string;
  tone: IcicleTone;
}

export interface FileRow {
  path: string;
  href: string;
  lines: number;
  covered: number;
  pct: string;
  tone: IcicleTone;
  /** The `/sc:test` command the Coverage pill copies. */
  command: string;
  /** `null` where fallow recorded none for the file; else with the `/sc:analyze`
      command its pill copies. */
  maintainability: (FileFigure & { command: string }) | null;
  /** `null` where no CRAP was scored; else with the `/sc:improve` command its pill copies. */
  crap: (FileFigure & { command: string }) | null;
}

export interface GapGroup {
  dimension: Dimension;
  label: string;
  rows: {
    id: string;
    anchor: string;
    title: string;
    kind: string;
    prompt: string;
    /** A gap's way back to the card its figure is drawn on, where it has one. */
    seeIn?: { href: string; label: string };
  }[];
}

export interface BoardViewRow extends BoardRow {
  complete: boolean;
  links: { label: string; href: string }[];
}

/** One screenshot's distance from its tile, as a row of the Tiles section prints it. */
export interface TileDistanceRow {
  key: string;
  board: string;
  /** `31.8 %`. */
  distance: string;
  /** Past the gap's line: the row is a tile-mismatch gap too. */
  far: boolean;
  /** `tile → screenshot`, or `null` when the two are one size. */
  size: string | null;
  /** The shot view, where the screenshot sits beside its tile. */
  href: string;
}

export interface WorkspaceView {
  name: string;
  path: string;
  category: Workspace['category'];
  core: boolean;
  /** An app its children's consoles are served from (`core-packages.ts`). */
  servesChildren: boolean;
  tools: string;
  tiles: TileView[];
  code: CodeSection;
  health: HealthSection | null;
  files: { rows: FileRow[]; total: number; more: string | null } | null;
  gaps: {
    count: number;
    groups: GapGroup[];
    /** The components left without a story on purpose, each with why: none is a gap. */
    exceptions: ExceptionView[];
  };
  /** Its own Screen states cards, after its gaps: an app's routes, never the repository's. */
  states: WorkspaceStates;
  /** Where its routes take their metadata from; `null` with no App Router route. */
  pageMetadata: PageMetadataView | null;
  /** How far its routes move, and the code that may move them; `null` with neither. */
  layoutShift: LayoutShiftView | null;
  inventory: {
    heading: 'Components' | 'Screens';
    count: number;
    /** The rows with a story, a tile and a baseline. */
    complete: number;
    noun: 'component' | 'screen';
    /** Every row: the page folds them, per tier, with `foldInventory`. */
    rows: InventoryRow[];
    /**
     * The filter: `All`, `Incomplete N` while some rows are, then each tier; `null` when
     * that leaves nothing to choose between.
     */
    tiers: FilterOption[] | null;
  } | null;
  boards: {
    count: number;
    complete: number;
    rows: BoardViewRow[];
    /** The state filter, `null` while every board is complete: an empty choice is no choice. */
    states: FilterOption[] | null;
  } | null;
  tileDistances: {
    count: number;
    /** How many rows are past the gap's line. */
    far: number;
    /** `50 %`, the distance past which a row is a gap (TILE_MISMATCH). */
    limit: string;
    /** `over 50 %`, the line the Status badge names. */
    line: string;
    bands: { label: string; count: number; far: boolean }[];
    /** The farthest few, farthest first. */
    rows: TileDistanceRow[];
    foot: string;
  } | null;
}

const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0);
const thousands = (n: number) => n.toLocaleString('en-US');

const toolsLine = (m: Measurement) =>
  Object.entries(m.tools)
    .filter(([tool]) => tool !== 'node')
    .map(([tool, version]) => `${tool} ${version}`)
    .join(' · ');

const gapsIn = (m: Measurement, ws: Workspace, d?: Dimension) =>
  m.gaps.filter((g) => g.workspace === ws.name && (d === undefined || g.dimension === d));

/** `measured`, or `gaps` when the dimension has any open on this workspace. */
const stateOf = (m: Measurement, ws: Workspace, d: Dimension): StatTileState =>
  gapsIn(m, ws, d).length > 0 ? 'gaps' : 'measured';

const METER_LABEL: Record<Dimension, string> = {
  code: 'Code: lines covered',
  visual: 'Visual: checks with no gap left',
  acceptance: 'Acceptance: visited by a scenario',
  health: 'Health: functions under the ceiling',
};
const HUE: Record<Dimension, MeterHue> = {
  code: 'chart',
  visual: 'chart-2',
  acceptance: 'chart-3',
  health: 'chart-4',
};

function codeTile(m: Measurement, ws: Workspace, code: MeasuredCode): TileView {
  const { covered, total, pct } = code.lines;
  const floor = code.floor === undefined ? '' : ` · floor ${code.floor}`;
  return {
    label: 'Code',
    value: `${pct}%`,
    detail: `${thousands(covered)} of ${thousands(total)} lines${floor}`,
    state: stateOf(m, ws, 'code'),
    meter: {
      label: METER_LABEL.code,
      value: pct,
      ...(code.floor === undefined ? {} : { floor: code.floor }),
      hue: HUE.code,
    },
  };
}

type MeasuredVisual = Extract<Workspace['dimensions']['visual'], { state: 'measured' }>;

/** The home's Visual count (`visualShare`) over this workspace alone, so full means no gap. */
function visualTile(m: Measurement, ws: Workspace, visual: MeasuredVisual): TileView {
  const share = visualShare({ ...m, workspaces: [ws] });
  return {
    label: 'Visual',
    value: `${share.part} / ${share.whole}`,
    detail: `${visual.screens === undefined ? 'components and boards' : 'screens and routes'} with no gap left`,
    state: stateOf(m, ws, 'visual'),
    meter: {
      label: METER_LABEL.visual,
      value: visualPercent(share) ?? 0,
      hue: HUE.visual,
    },
  };
}

type MeasuredValue = Extract<Workspace['dimensions'][Dimension], { state: 'measured' }>;

function measuredTile(m: Measurement, ws: Workspace, value: MeasuredValue): TileView {
  switch (value.dimension) {
    case 'code':
      return codeTile(m, ws, value);
    case 'visual':
      return visualTile(m, ws, value);
    case 'acceptance': {
      const n = value.features.length;
      const visited = value.scenarios > 0;
      return {
        label: 'Acceptance',
        value: String(value.scenarios),
        detail: `scenarios in ${n} ${plural(n, 'feature')}`,
        state: visited ? stateOf(m, ws, 'acceptance') : 'gaps',
        meter: {
          label: METER_LABEL.acceptance,
          value: visited ? 100 : 0,
          hue: HUE.acceptance,
        },
      };
    }
    case 'health': {
      const over = value.overCeiling;
      return {
        label: 'Health',
        value: `${over} over ${CEILING}`,
        detail:
          over === 0
            ? 'every function under the ceiling'
            : `${over} ${plural(over, 'function')} over the ceiling`,
        state: 'measured',
        // The measurement counts the functions over the ceiling, not all of them:
        // over 0, there is no share to draw.
        ...(over === 0
          ? { meter: { label: METER_LABEL.health, value: 100, hue: HUE.health } }
          : {}),
      };
    }
  }
}

function tileOf(m: Measurement, ws: Workspace, d: Dimension): TileView {
  const value = ws.dimensions[d];
  const label = DIMENSION_LABEL[d];
  if (value.state === 'unmeasured')
    return {
      label,
      value: 'none',
      detail: value.reason,
      state: 'unmeasured',
      meter: { label: METER_LABEL[d], value: null, hue: HUE[d] },
    };
  if (value.state === 'not-applicable')
    return { label, value: '—', detail: value.reason, state: 'not-applicable' };
  return measuredTile(m, ws, value);
}

/* ── Files ───────────────────────────────────────────────────────────── */

const baseName = (path: string) => String(path.split('/').at(-1)).replace(/\.[^.]+$/, '');

const byLinesThenPath = (a: FileValue, b: FileValue) =>
  b.lines.total - a.lines.total || a.path.localeCompare(b.path, 'en');

function coverageTone(file: FileValue, floor: number | undefined): IcicleTone {
  if (file.lines.pct === 0) return 'danger';
  if (floor !== undefined && file.lines.pct < floor) return 'warning';
  return 'success';
}

function crapTone(crap: number): IcicleTone {
  if (crap < 15) return 'success';
  if (crap < 30) return 'warning';
  return 'danger';
}

/** A leaf's figure and colour in one view, or `null` where fallow has no figure. */
type Paint = (file: FileValue) => { detail: string; tone: IcicleTone } | null;

function fileTree(ws: Workspace, code: MeasuredCode, detail: string, paint: Paint) {
  const groups = new Map<string, FileValue[]>();
  for (const file of [...code.files].sort(byLinesThenPath)) {
    const group = file.group ?? '(root)';
    groups.set(group, [...(groups.get(group) ?? []), file]);
  }
  const lines = (files: readonly FileValue[]) => sum(files.map((f) => f.lines.total));
  const root: IcicleNode = {
    label: ws.name,
    detail: `${kilo(code.lines.total)} lines · ${detail}`,
    children: [...groups]
      .sort(([, a], [, b]) => lines(b) - lines(a))
      .map(([group, files]) => ({
        label: group,
        detail: `${kilo(lines(files))} lines`,
        children: files.map((file) => {
          const painted = paint(file);
          return {
            label: baseName(file.path),
            ...(painted === null ? {} : { detail: painted.detail }),
            weight: file.lines.total,
            tone: painted?.tone ?? 'neutral',
          };
        }),
      })),
  };
  return root;
}

const paintCoverage =
  (floor: number | undefined): Paint =>
  (file) => ({ detail: `${file.lines.pct}%`, tone: coverageTone(file, floor) });

const paintCrap: Paint = (file) =>
  file.crap === undefined
    ? null
    : { detail: `CRAP ${file.crap}`, tone: crapTone(file.crap) };

const maintainabilityTone = (score: number): IcicleTone =>
  score < 70 ? 'warning' : 'success';

const paintMaintainability: Paint = (file) =>
  file.maintainability === undefined
    ? null
    : {
        detail: `maintainability ${file.maintainability}`,
        tone: maintainabilityTone(file.maintainability),
      };

/** A lens's figure for the files table, or `null` where the file has none. */
const figure = (value: number | undefined, tone: (n: number) => IcicleTone) =>
  value === undefined ? null : { value: String(value), tone: tone(value) };

/** A figure with the command its pill copies; no figure, no command. */
const withCommand = (data: FileFigure | null, command: string) =>
  data === null ? null : { ...data, command };

function coverageLegend(floor: number | undefined): LegendItem[] {
  return [
    ...(floor === undefined
      ? [{ label: 'covered', tone: 'success' as const }]
      : [
          { label: 'at or over the floor', tone: 'success' as const },
          { label: 'under the floor', tone: 'warning' as const },
        ]),
    { label: '0%', tone: 'danger' },
  ];
}

const UNMEASURED_REASON =
  'This workspace configures no coverage, so no file can be drawn. Its first gap is the one that fixes that.';

function codeSection(ws: Workspace): CodeSection {
  const code = ws.dimensions.code;
  if (code.state === 'unmeasured')
    return { state: 'unmeasured', title: 'Not measured', reason: UNMEASURED_REASON };
  if (code.state === 'not-applicable')
    return { state: 'not-applicable', title: 'Nothing to measure', reason: code.reason };
  return {
    state: 'measured',
    files: code.files.length,
    legend: coverageLegend(code.floor),
    root: fileTree(
      ws,
      code,
      `${code.lines.pct}% lines covered`,
      paintCoverage(code.floor),
    ),
  };
}

function fileViews(ws: Workspace): FileView[] {
  const code = ws.dimensions.code;
  if (code.state !== 'measured') return [];
  return [
    {
      value: 'crap',
      label: 'CRAP',
      legend: [
        { label: 'under 15', tone: 'success' },
        { label: '15–30', tone: 'warning' },
        { label: '30 and over', tone: 'danger' },
      ],
      root: fileTree(ws, code, 'CRAP by file', paintCrap),
    },
    {
      value: 'coverage',
      label: 'Coverage',
      legend: coverageLegend(code.floor),
      root: fileTree(ws, code, 'coverage by file', paintCoverage(code.floor)),
    },
    {
      value: 'maintainability',
      label: 'Maintainability',
      legend: [
        { label: '70 and over', tone: 'success' },
        { label: 'under 70', tone: 'warning' },
      ],
      root: fileTree(ws, code, 'maintainability by file', paintMaintainability),
    },
  ];
}

/** `3 functions over the ceiling`, `no dead files`. */
const counted = (n: number, one: string, many: string) =>
  `${n === 0 ? 'no' : n} ${n === 1 ? one : many}`;

/** What the file lenses say of CRAP: fallow's, estimated or measured; none for Python, which needs coverage. */
function crapNote(source: Measurement['health']['crapSource']): string {
  if (source === 'estimated')
    return 'CRAP is estimated until the measure step feeds coverage-final.json to fallow.';
  if (source === 'measured') return 'CRAP is measured from coverage-final.json.';
  return 'CRAP is not measured: it needs the coverage of a test run.';
}

function healthSection(m: Measurement, ws: Workspace): HealthSection | null {
  const health = ws.dimensions.health;
  if (health.state !== 'measured') return null;
  const targets = targetViews(
    m,
    m.health.refactorTargets.filter((t) => holds(ws.path, t.path)),
  );
  const found = [
    counted(
      health.overCeiling,
      'function over the ceiling',
      'functions over the ceiling',
    ),
    counted(health.deadFiles, 'dead file', 'dead files'),
    counted(health.deadExports, 'dead export', 'dead exports'),
    counted(targets.length, 'refactor target', 'refactor targets'),
  ];
  // fallow scores a JavaScript or TypeScript workspace; the Python tools score none.
  const scored = health.score !== undefined && health.grade !== undefined;
  return {
    title: `Health · ${ws.name}`,
    caption: `${scored ? 'fallow' : 'radon, complexipy and vulture'} on this workspace alone: ${found.join(', ')}.`,
    ...(scored ? { score: health.score, grade: health.grade } : {}),
    overCeiling: health.overCeiling,
    source: healthSource(m, scored),
    penalties: (health.penalties ?? []).map((p) => ({
      name: penaltyLabel(p.name),
      points: p.points,
    })),
    views: fileViews(ws),
    note: `${crapNote(scored ? m.health.crapSource : undefined)} Maintainability: under 70 is low.`,
    targets,
    accepted: acceptedViews(m, (path) => holds(ws.path, path)),
  };
}

/** The folder every path shares, `src/` for a package, or `''`. */
function sharedFolder(paths: readonly string[]): string {
  const first = paths[0]?.split('/') ?? [];
  let depth = 0;
  while (
    depth < first.length - 1 &&
    paths.every((p) => p.split('/')[depth] === first[depth])
  )
    depth += 1;
  return depth === 0 ? '' : `${first.slice(0, depth).join('/')}/`;
}

function filesTable(m: Measurement, ws: Workspace): WorkspaceView['files'] {
  const code = ws.dimensions.code;
  if (code.state !== 'measured') return null;
  const sorted = [...code.files].sort(byLinesThenPath);
  const shown = sorted.filter((f, i) => i < FILES_SHOWN || f.lines.pct < 100);
  const prefix = sharedFolder(code.files.map((f) => f.path));
  const folded = sorted.length - shown.length;
  return {
    total: sorted.length,
    rows: shown.map((f) => ({
      path: f.path.slice(prefix.length),
      href: blobHref(m, ws.path, f.path),
      lines: f.lines.total,
      covered: f.lines.covered,
      pct: `${f.lines.pct}%`,
      tone: coverageTone(f, code.floor),
      command: coveragePrompt(ws.path, f.path),
      maintainability: withCommand(
        figure(f.maintainability, maintainabilityTone),
        maintainabilityPrompt(ws.path, f.path),
      ),
      crap: withCommand(figure(f.crap, crapTone), crapPrompt(ws.path, f.path)),
    })),
    more: folded === 0 ? null : `${folded} more ${plural(folded, 'file')}, each at 100%`,
  };
}

/** A gap's way back to the card that draws its figure, for the kinds that have one.
 * An audit that measures no Visual files the gap and draws no card to go to. */
function seeIn(ws: Workspace, kind: GapKind, titles: Readonly<Record<string, string>>) {
  const drawn = ws.dimensions.visual.state === 'measured';
  const card = drawn ? gapCard(kind) : undefined;
  if (card === undefined) return {};
  const title = titles[card.title] ?? card.title;
  return { seeIn: { href: card.hash, label: `See it in ${title}` } };
}

/** A component its repository leaves without a story, as the page lists it. */
export interface ExceptionView {
  component: string;
  reason: string;
}

const exceptionsOf = ({ dimensions: { visual } }: Workspace): ExceptionView[] =>
  (visual.state === 'measured' ? (visual.noStory ?? []) : []).map(
    ({ component, reason = 'No reason given in census.config.json.' }) => ({
      component,
      reason,
    }),
  );

function gapsOf(
  m: Measurement,
  ws: Workspace,
  titles: Readonly<Record<string, string>> = {},
): WorkspaceView['gaps'] {
  const groups = DIMENSIONS.map((dimension) => ({
    dimension,
    label: DIMENSION_LABEL[dimension],
    rows: gapsIn(m, ws, dimension).map((g) => ({
      id: g.id,
      anchor: gapAnchor(g.id),
      title: g.title,
      kind: g.kind,
      prompt: gapPrompt(
        {
          ...g,
          urls: [...openUrls(ws, g), ...slowUrls(ws, g)],
          scenarios: notRunScenarios(ws, g),
        },
        ws.path,
      ),
      ...seeIn(ws, g.kind, titles),
    })),
  })).filter((g) => g.rows.length > 0);
  return {
    count: sum(groups.map((g) => g.rows.length)),
    groups,
    exceptions: exceptionsOf(ws),
  };
}

const complete = (item: InventoryItem) =>
  item.story !== undefined && item.tiled && item.baselined;

/** `screens-blog-about--default` → `about · default`. */
function screenName(ws: Workspace, story: string): string {
  const prefix = `screens-${workspaceLeaf(ws)}-`;
  const own = story.startsWith(prefix) ? story.slice(prefix.length) : story;
  return own.replace('--', ' · ');
}

/**
 * Storybook opens the component's docs page and the set its one shot; a measurement
 * written before either was recorded falls back to the first story and the tier section.
 */
function storybookHref(story: string, docs: string | undefined): string {
  return docs === undefined
    ? `${STORYBOOK}?path=/story/${story}`
    : `${STORYBOOK}?path=/docs/${docs}`;
}

function setHref({ shot, tier }: InventoryItem): string {
  return shot === undefined
    ? `${SET_VIEWER}#vd-tier-${tier}`
    : `${SET_VIEWER}/shot/${encodeURIComponent(shot)}`;
}

function inventoryRow(m: Measurement, ws: Workspace, item: InventoryItem): InventoryRow {
  const { story, board } = item;
  return {
    key: item.name,
    name: item.tier === 'screens' ? screenName(ws, item.name) : item.name,
    tier: item.tier,
    story: story !== undefined,
    tiled: item.tiled,
    baselined: item.baselined,
    complete: complete(item),
    links: [
      ...(story === undefined
        ? []
        : [{ label: 'Storybook', href: storybookHref(story, item.docs) }]),
      ...(board === undefined
        ? []
        : [{ label: 'board', href: blobHref(m, `designs/exports/${board}.png`) }]),
      ...(item.baselined ? [{ label: 'set', href: setHref(item) }] : []),
    ],
  };
}

/**
 * `All`, then `Incomplete N` while any row is, then each tier the rows carry, in their
 * order, with its count. An option that picks every row is no choice, so a single
 * tier, or `Incomplete` when none is complete, is left out.
 */
function tierOptions(
  items: readonly InventoryItem[],
  incomplete: number,
): FilterOption[] | null {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.tier, (counts.get(item.tier) ?? 0) + 1);
  const tiers =
    counts.size < 2
      ? []
      : [...counts].map(([tier, n]) => ({ value: tier, label: `${tier} ${n}` }));
  const states =
    incomplete === 0 || incomplete === items.length
      ? []
      : [{ value: INCOMPLETE, label: `Incomplete ${incomplete}` }];
  if (tiers.length === 0 && states.length === 0) return null;
  return [{ value: ALL, label: 'All' }, ...states, ...tiers];
}

function inventoryOf(m: Measurement, ws: Workspace): WorkspaceView['inventory'] {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured' || !visual.inventory?.length) return null;
  const items = visual.inventory;
  const screens = items.every((item) => item.tier === 'screens');
  const done = items.filter(complete).length;
  return {
    heading: screens ? 'Screens' : 'Components',
    count: items.length,
    complete: done,
    noun: screens ? 'screen' : 'component',
    rows: items.map((item) => inventoryRow(m, ws, item)),
    tiers: tierOptions(items, items.length - done),
  };
}

function boardsOf(m: Measurement, ws: Workspace): WorkspaceView['boards'] {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured' || !visual.boards?.length) return null;
  const rows = visual.boards.map((row) => ({
    ...row,
    complete: boardComplete(row),
    links: [
      { label: 'board', href: blobHref(m, `designs/${row.stem}.pen`) },
      ...(row.png
        ? [{ label: 'PNG', href: blobHref(m, `designs/exports/${row.stem}.png`) }]
        : []),
    ],
  }));
  const complete = rows.filter((row) => row.complete).length;
  const incomplete = rows.length - complete;
  return {
    count: rows.length,
    complete,
    rows,
    states:
      incomplete === 0
        ? null
        : [
            { value: ALL, label: `All ${rows.length}` },
            { value: INCOMPLETE, label: `Incomplete ${incomplete}` },
          ],
  };
}

const LAST_BAND = TILE_BANDS.length - 1;

/** The workspace's tile distances: every band counted, the farthest few listed. */
function tileDistancesOf(ws: Workspace): WorkspaceView['tileDistances'] {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured' || !visual.tileDistances?.length) return null;
  const all = visual.tileDistances;
  const rows = all.slice(0, TILES_SHOWN).map((row) => ({
    key: row.key,
    board: row.board,
    distance: `${row.distance} %`,
    far: mismatched(row),
    size: row.sizeDelta ?? null,
    href: `${SET_VIEWER}/shot/${encodeURIComponent(row.key)}`,
  }));
  return {
    count: all.length,
    far: all.filter(mismatched).length,
    limit: `${TILE_MISMATCH} %`,
    line: `over ${TILE_MISMATCH} %`,
    bands: tileBands(all).map((band, i) => ({ ...band, far: i === LAST_BAND })),
    rows,
    foot:
      rows.length === all.length
        ? `Every one of ${thousands(all.length)}, farthest first.`
        : `The ${rows.length} farthest of ${thousands(all.length)}, farthest first.`,
  };
}

/**
 * The page at `/<slug>`, or `null` when no workspace lives there. `map` is the
 * measured repository's feature map.
 */
export function workspaceView(
  m: Measurement,
  slug: string,
  map: FeatureMap = FEATURE_MAP,
): WorkspaceView | null {
  const ws = m.workspaces.find((w) => workspaceSlug(m, w) === slug);
  if (ws === undefined) return null;
  const layoutShift = layoutShiftView(m, ws);
  // A gap names its card as the card names itself: Web vitals once it draws the paints.
  const titles: Record<string, string> = isVitals({ layoutShift })
    ? { 'Layout shift': 'Web vitals' }
    : {};
  return {
    name: ws.name,
    path: ws.path,
    category: ws.category,
    core: isCore(m, ws),
    servesChildren: servesChildren(m, ws),
    tools: toolsLine(m),
    tiles: DIMENSIONS.map((d) => tileOf(m, ws, d)),
    code: codeSection(ws),
    health: healthSection(m, ws),
    files: filesTable(m, ws),
    gaps: gapsOf(m, ws, titles),
    states: workspaceStatesOf(m, ws.name, map),
    pageMetadata: pageMetadataView(ws, map),
    layoutShift,
    inventory: inventoryOf(m, ws),
    boards: boardsOf(m, ws),
    tileDistances: tileDistancesOf(ws),
  };
}
