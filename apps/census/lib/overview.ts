/**
 * The measured home, section by section, as plain data. Every figure is read
 * off the committed measurement and history; the components only draw it.
 * Built once at build, for the whole repository; a category's page is built
 * from the same measurement kept to its workspaces (`category-view.ts`).
 */
import type { IcicleNode, IcicleTone } from '@gate/ui-extend';

import { DEAD_PAGES, type DeadKind } from './dead-code-pages.ts';
import { boundariesPrompt } from './dead-code-prompt.ts';
import { type DeadCodeView, deadCodeView } from './dead-code-view.ts';
import type { FindingsView } from './findings.ts';
import { exemptFromLoading, FEATURE_MAP, type FeatureMap } from './features.ts';
import { gapRows, type GapRow } from './filter.ts';
import { listed, loadingPrompt } from './gap-prompt.ts';
import {
  appShare,
  appsByPath,
  componentsOf,
  farFromTile,
  overCeilingOf,
  routeStates,
  scopeShare,
  staticReach,
  unstoriedShare,
  type Share,
  visualShare,
} from './figures.ts';
import {
  DIMENSIONS,
  type Dimension,
  type History,
  type Measurement,
} from './measurement.ts';
import { STYLING_PAGES, type StylingKind } from './styling-pages.ts';
import { type StylingView, stylingView } from './styling-view.ts';
import { summaryOf, type Summary } from './summary.ts';
import { workspaceHref } from './workspace-address.ts';
import { WORKSPACE_SECTION } from './workspace-sections.ts';
import {
  type AcceptedView,
  acceptedViews,
  type TargetView,
  targetViews,
} from './targets.ts';
import {
  DIMENSION_LABEL,
  WINDOW_DAYS,
  deltaOf,
  lastPerDay,
  trendSeries,
  type TrendSeries,
} from './trend.ts';
import { holds } from './workspace-path.ts';
import { capitalized } from './words.ts';
import { readRouteState } from './route-gap.ts';

export const WINDOW = `${WINDOW_DAYS} d`;
export const MEASURE_COMMAND = 'pnpm census:measure';

export interface CoverageRowView {
  dimension: Dimension;
  name: string;
  detail: string;
  value: number;
  delta?: number;
}

export interface MetricRow {
  key: string;
  /** The dimension the row belongs to; `dimension` is its label, as the table prints it. */
  of: Dimension;
  dimension: string;
  metric: string;
  value: string;
  unit: string;
  change: string;
  period: string;
}

export interface SparkView {
  label: string;
  value: string;
  /** A second figure beside the value, in small type. */
  aside?: string;
  /** Absent when the history does not reach back the whole window. */
  delta: number | undefined;
  better: 'up' | 'down';
  series: number[];
}

export interface NamedCount {
  name: string;
  detail: string;
  value: string;
  /** 0–100, for a count that is part of a measured total. */
  share?: number;
  /** The page that lists what the row counts; none where there is nothing to list. */
  href?: string;
}

export interface PyramidView {
  bands: {
    dimension: 'code' | 'visual' | 'acceptance';
    label: string;
    count: number;
  }[];
  caption?: string;
}

export interface Overview {
  summary: Summary;
  coverage: CoverageRowView[];
  metrics: MetricRow[];
  /**
   * The vitest cases by kind under the scenarios: unit, integration, end to
   * end. The Code page's pyramid. `null` until a measurement carries the split.
   */
  testPyramid: PyramidView | null;
  gapPills: {
    gaps: { dimension: Dimension; label: string; count: number }[];
    caption: string;
  };
  stories: {
    unstoried: number;
    total: number;
    workspaces: {
      name: string;
      total: number;
      missing: string[];
      href: string;
      missingHref: string;
    }[];
  };
  trend: TrendSeries[];
  /** `null` on a category's page, as `dead` and `styling` are: fallow scores the repository. */
  health: {
    /** fallow's score and grade; absent with no JavaScript or TypeScript to score. */
    score?: number;
    grade?: string;
    /** The functions over the ceiling: the headline where no score was measured. */
    overCeiling: number;
    delta?: number;
    source: string;
    penalties: { name: string; points: number }[];
    /** fallow's function profiles; absent with nothing fallow read. */
    unitSize?: readonly [number, number, number, number];
    interfacing?: readonly [number, number, number, number];
    sparks: SparkView[];
  } | null;
  dead: {
    rows: NamedCount[];
    /** The page over every kind; none where the measurement kept no paths. */
    href?: string;
    /** What the dead code pages draw. */
    pages: DeadCodeView;
    boundariesConfigured: boolean;
    /** The command the boundaries note copies, where fallow ran. */
    boundariesPrompt?: string;
  } | null;
  styling: {
    score: number;
    grade: string;
    source: string;
    /** Empty when the measurement recorded none. */
    penalties: { name: string; points: number }[];
    findings: NamedCount[];
    /** The page over every kind; none where the measurement kept no paths. */
    href?: string;
    /** What the styling health pages draw. */
    pages: StylingView;
  } | null;
  hotspots: {
    dots: {
      path: string;
      churn: number;
      complexity: number;
      hot: boolean;
      label?: 'start' | 'end';
    }[];
    complexity: IcicleNode;
    targets: TargetView[];
    targetCount: number;
    accepted: AcceptedView[];
  };
  codeCoverage: IcicleNode;
  gaps: GapRow[];
}

const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0);
const shareText = ({ part, whole }: Share) => `${part} / ${whole}`;

/** `+7`, `−3` (a minus sign, not a hyphen), `0`. */
export function signed(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${Math.abs(n)}`;
  return '0';
}

/** `15290` → `15.3k`; below a thousand, the number. */
export function kilo(n: number): string {
  return n < 1000 ? String(n) : `${Math.round(n / 100) / 10}k`;
}

const latest = (history: History) => history.points.at(-1);
const dimensionDelta = (history: History, d: Dimension) =>
  deltaOf(history.points, (p) => p.dimensions[d]);

/** The line under each dimension's name in the coverage card: the counts behind its headline. */
export function coverageDetails(
  m: Measurement,
  map: FeatureMap,
): Record<Dimension, string> {
  const reach = staticReach(m);
  const visual = visualShare(m);
  const apps = appShare(m, map);
  const scopes = scopeShare(m);
  const far = farFromTile(m);
  return {
    code:
      reach === null
        ? 'lines covered'
        : `lines covered · ${reach}% of files reached by a test`,
    visual:
      `${visual.part} of ${visual.whole} with no gap left to file` +
      (far === 0 ? '' : ` · ${far} far from their tile`),
    acceptance: `${apps.part} of ${apps.whole} apps a scenario visits`,
    health: `${scopes.part} of ${scopes.whole} scopes under the complexity ceiling`,
  };
}

function coverageRows(
  m: Measurement,
  history: History,
  map: FeatureMap,
): CoverageRowView[] {
  const detail = coverageDetails(m, map);
  return DIMENSIONS.map((dimension) => {
    const delta = dimensionDelta(history, dimension);
    return {
      dimension,
      name: DIMENSION_LABEL[dimension],
      detail: detail[dimension],
      value: latest(history)?.dimensions[dimension] ?? 0,
      ...(delta === undefined ? {} : { delta }),
    };
  });
}

const change = (delta: number | undefined, unit = '') =>
  delta === undefined ? '—' : `${signed(delta)}${unit}`;

function metricRows(m: Measurement, history: History, map: FeatureMap): MetricRow[] {
  const routes = routeStates(m, map);
  const code = latest(history)?.dimensions.code;
  const row = (
    key: string,
    d: Dimension,
    metric: string,
    value: string,
    unit: string,
    delta?: number,
    pts = true,
  ): MetricRow => ({
    key,
    of: d,
    dimension: DIMENSION_LABEL[d],
    metric,
    value,
    unit,
    change: change(delta, pts ? ' pts' : ''),
    period: WINDOW,
  });
  const now = (
    key: string,
    d: Dimension,
    metric: string,
    value: string,
    unit: string,
  ): MetricRow => ({
    key,
    of: d,
    dimension: DIMENSION_LABEL[d],
    metric,
    value,
    unit,
    change: '—',
    period: 'now',
  });
  return [
    row(
      'code',
      'code',
      'lines covered',
      code === undefined || code === null ? '—' : String(code),
      '%',
      dimensionDelta(history, 'code'),
    ),
    row(
      'visual',
      'visual',
      'stories · routes · boards',
      shareText(visualShare(m)),
      'checks',
      dimensionDelta(history, 'visual'),
    ),
    row(
      'acceptance',
      'acceptance',
      'apps visited',
      shareText(appShare(m, map)),
      'apps',
      dimensionDelta(history, 'acceptance'),
    ),
    row(
      'health',
      'health',
      'scopes under the ceiling',
      shareText(scopeShare(m)),
      'scopes',
      dimensionDelta(history, 'health'),
    ),
    row(
      'score',
      'health',
      'fallow score',
      m.health.score === undefined ? '—' : String(m.health.score),
      'of 100',
      deltaOf(history.points, (p) => p.fallow.score),
      false,
    ),
    now(
      'unstoried',
      'visual',
      'components without a story',
      shareText(unstoriedShare(m)),
      'components',
    ),
    now(
      'loading',
      'visual',
      'routes without loading',
      `${routes.loading.none} / ${routes.total}`,
      'routes',
    ),
    ...DIMENSIONS.map((d) =>
      now(`gaps-${d}`, d, 'gaps left to file', String(gapCount(m, d)), 'gaps'),
    ),
  ];
}

/** A share as a whole percentage, `0` of nothing. */
const percentOf = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100);

/**
 * The pyramid as it is usually drawn: unit tests at the base, integration tests
 * over them, end-to-end scenarios at the tip. Each band borrows a dimension's
 * hue, base first, since the figure colours a band by one. When integration
 * outnumbers unit the figure is not a pyramid, and that is the finding.
 */
function testPyramidOf(m: Measurement): PyramidView | null {
  const { vitest, acceptance } = m.pyramid;
  if (vitest === undefined) return null;
  const cases = vitest.unit + vitest.integration;
  return {
    bands: [
      { dimension: 'code', label: 'Unit · vitest cases', count: vitest.unit },
      {
        dimension: 'visual',
        label: 'Integration · vitest cases',
        count: vitest.integration,
      },
      { dimension: 'acceptance', label: 'End to end · scenarios', count: acceptance },
    ],
    caption: `Log scale · ${percentOf(vitest.unit, cases)}% of the ${kilo(cases)} vitest cases are unit tests`,
  };
}

const PILL_LABEL: Record<Dimension, string> = {
  code: 'code',
  visual: 'visual',
  acceptance: 'accept.',
  health: 'health',
};

/** The gaps a dimension left to file: one bar of the pills, one row of the metrics. */
const gapCount = (m: Measurement, dimension: Dimension) =>
  m.gaps.filter((g) => g.dimension === dimension).length;

function gapPillsOf(m: Measurement): Overview['gapPills'] {
  return {
    gaps: DIMENSIONS.map((dimension) => ({
      dimension,
      label: PILL_LABEL[dimension],
      count: gapCount(m, dimension),
    })),
    caption: `${m.gaps.length} gaps, each one an issue to file.`,
  };
}

function storiesOf(m: Measurement): Overview['stories'] {
  const share = unstoriedShare(m);
  const missing = (name: string) =>
    m.gaps
      .filter((g) => g.kind === 'story-missing' && g.workspace === name)
      .map((g) => g.subject);
  return {
    unstoried: share.part,
    total: share.whole,
    workspaces: componentsOf(m)
      .filter((c) => c.unstoried > 0)
      .map((c) => ({
        name: c.ws.name,
        total: c.total,
        missing: missing(c.ws.name),
        href: workspaceHref(m, c.ws),
        missingHref: `${workspaceHref(m, c.ws)}#${WORKSPACE_SECTION.gaps.id}`,
      })),
  };
}

/** The App Router's Screen states card, as `statesOf` reads it. */
export interface StatesView {
  caption: string;
  pies: { name: string; own: number; inherited: number; none: number }[];
  heading: string;
  withoutLoading: { app: string; path: string; routes: string[]; prompt: string }[];
}

/**
 * The Screen states card: the route pies, and each app's routes without loading,
 * from their gaps. A route the map exempts from loading is never listed, even
 * from a measurement written before the exemption.
 */
export function statesOf(m: Measurement, map: FeatureMap): StatesView {
  const s = routeStates(m, map);
  const apps = appsByPath(map);
  const appOf = new Map(m.workspaces.map((ws) => [ws.name, apps[ws.path] ?? ws.name]));
  const pathOf = new Map(m.workspaces.map((ws) => [ws.name, ws.path]));
  const byApp = new Map<string, { path: string; routes: string[] }>();
  for (const gap of m.gaps) {
    if (gap.kind !== 'route-state-missing') continue;
    const { route, state } = readRouteState(gap.subject);
    if (state !== 'loading') continue;
    const app = appOf.get(gap.workspace) ?? gap.workspace;
    const row = byApp.get(app) ?? {
      path: pathOf.get(gap.workspace) ?? gap.workspace,
      routes: [],
    };
    row.routes.push(route);
    byApp.set(app, row);
  }
  const inherited = s.error.own + s.error.none + s.notFound.own + s.notFound.none === 0;
  const root = s.apps.length === 1 ? "the app's root" : "each app's root";
  const caption =
    s.total === 0
      ? 'No Next.js route is measured.'
      : `Next.js route files across ${s.total} routes in ${listed(s.apps)}.${inherited ? ` error and not-found are inherited from ${root}.` : ''}`;
  return {
    caption,
    pies: [
      { name: 'loading', ...s.loading },
      { name: 'error', ...s.error },
      { name: 'not-found', ...s.notFound },
    ],
    heading: `${s.loading.none} routes without loading`,
    withoutLoading: [...byApp].flatMap(([app, { path, routes }]) => {
      const kept = routes.filter((route) => !exemptFromLoading(map, path, route));
      return kept.length === 0
        ? []
        : [{ app, path, routes: kept, prompt: loadingPrompt(path, kept) }];
    }),
  };
}

function sparksOf(m: Measurement, history: History): SparkView[] {
  const points = history.points;
  const last = latest(history)!;
  const spark = (
    label: string,
    pick: (p: (typeof points)[number]) => number | undefined,
    value: string,
    better: 'up' | 'down',
  ): SparkView => ({
    label,
    value,
    delta: deltaOf(points, (p) => pick(p) ?? null),
    better,
    series: lastPerDay(points).flatMap((p) => pick(p) ?? []),
  });
  const { crapOver, dupPct } = last.fallow;
  const semantic = m.health.duplication?.semanticPct;
  // CRAP and duplication are fallow's: with none measured, their sparks are left out.
  return [
    ...(crapOver === undefined
      ? []
      : [spark('CRAP ≥ 30', (p) => p.fallow.crapOver, String(crapOver), 'down')]),
    spark(
      'Over ceiling',
      (p) => p.fallow.overCeiling,
      String(last.fallow.overCeiling),
      'down',
    ),
    ...(dupPct === undefined
      ? []
      : [
          {
            ...spark('Duplication', (p) => p.fallow.dupPct, `${dupPct}%`, 'down'),
            ...(semantic === undefined ? {} : { aside: `${semantic}% semantic` }),
          },
        ]),
    spark('Dead files', (p) => p.fallow.deadFiles, String(m.health.dead.files), 'down'),
  ];
}

type Profile = NonNullable<Overview['health']>['unitSize'];

/**
 * Where a Health headline comes from: fallow's score when one was `scored`, else
 * the functions complexipy counted over the ceiling.
 */
export function healthSource(m: Measurement, scored: boolean): string {
  const [unit, tool] = scored
    ? ['of 100', 'fallow']
    : ['cognitive, over 20', 'complexipy'];
  const version = m.tools[tool];
  return version === undefined ? unit : `${unit} · ${tool} ${version}`;
}

function healthOf(m: Measurement, history: History): NonNullable<Overview['health']> {
  const delta = deltaOf(history.points, (p) => p.fallow.score);
  const { score, grade, profiles } = m.health;
  return {
    ...(score === undefined || grade === undefined ? {} : { score, grade }),
    overCeiling: overCeilingOf(m),
    ...(delta === undefined ? {} : { delta }),
    source: healthSource(m, score !== undefined),
    penalties: m.health.penalties,
    ...(profiles === undefined
      ? {}
      : {
          unitSize: profiles.unitSize as unknown as Profile,
          interfacing: profiles.interfacing as unknown as Profile,
        }),
    sparks: history.points.length === 0 ? [] : sparksOf(m, history),
  };
}

/** A count as its share of `total`, or the plain count when no total was measured. */
function shareRow(
  name: string,
  detail: string,
  count: number,
  total: number | undefined,
): NamedCount {
  if (!total) return { name, detail, value: String(count) };
  const share = Math.round((count / total) * 1000) / 10;
  return {
    name,
    detail: `${count.toLocaleString('en-US')} of ${total.toLocaleString('en-US')}`,
    value: `${share}%`,
    share,
  };
}

/** A count's row, or none where it was not measured: fallow's alone, absent for Python. */
const countRow = (name: string, detail: string, count: number | undefined) =>
  count === undefined ? [] : [{ name, detail, value: String(count) }];

/** `row` over the page of its kind: the split by priority and the link, where it has them. */
function linked<K extends string>(
  kind: K,
  pages: FindingsView<K>,
  row: NamedCount,
): NamedCount {
  const listed = pages.rows.find((r) => r.kind === kind);
  return listed?.href === undefined || listed.split === null
    ? row
    : { ...row, detail: listed.split, href: listed.href };
}

function deadRows({ health: { dead } }: Measurement, pages: DeadCodeView): NamedCount[] {
  const kinds: [DeadKind, NamedCount[]][] = [
    [
      'files',
      [shareRow('Unused files', 'files nothing imports', dead.files, dead.totalFiles)],
    ],
    [
      'exports',
      [
        shareRow(
          'Unused exports',
          'exports nothing imports',
          dead.exports,
          dead.totalExports,
        ),
      ],
    ],
    ['types', countRow('Unused types', 'types nothing references', dead.types)],
    [
      'unlisted-dependencies',
      countRow(
        'Unlisted dependencies',
        'imported, missing from package.json',
        dead.unlistedDeps,
      ),
    ],
    [
      'cycles',
      countRow('Circular dependencies', 'import cycles between modules', dead.cycles),
    ],
  ];
  return kinds.flatMap(([kind, rows]) => rows.map((row) => linked(kind, pages, row)));
}

function deadOf(m: Measurement): NonNullable<Overview['dead']> {
  const prompt = boundariesPrompt(m.tools);
  const pages = deadCodeView(m);
  return {
    rows: deadRows(m, pages),
    pages,
    ...(pages.split === null ? {} : { href: DEAD_PAGES.href }),
    boundariesConfigured: m.health.dead.boundaries === true,
    ...(prompt === undefined ? {} : { boundariesPrompt: prompt }),
  };
}

/** fallow's penalty name as the card reads it: `dead surface` → `Dead surface`. */
export function penaltyLabel(name: string): string {
  if (name === 'unit size') return 'Function size';
  if (name === 'structural') return 'Structure';
  return capitalized(name);
}

type Styling = NonNullable<Measurement['health']['styling']>;

function stylingRows(styling: Styling, pages: StylingView): NamedCount[] {
  const kinds: [StylingKind, NamedCount[]][] = [
    [
      'token-drift',
      countRow(
        'Token drift',
        'raw value where a design token exists',
        styling.tokenDrift,
      ),
    ],
    [
      'duplicate-blocks',
      countRow('Duplicate blocks', 'same declarations twice', styling.duplicateBlocks),
    ],
    [
      'complex-selectors',
      countRow(
        'Complex selectors',
        "over fallow's selector complexity",
        styling.complexSelectors,
      ),
    ],
    [
      'important',
      countRow('!important', 'declarations that force a win', styling.important),
    ],
    [
      'unused-classes',
      countRow('Unused classes', 'classes no file names', styling.unusedClasses),
    ],
  ];
  return kinds.flatMap(([kind, rows]) => rows.map((row) => linked(kind, pages, row)));
}

function stylingOf(m: Measurement): Overview['styling'] {
  const { styling } = m.health;
  const pages = stylingView(m);
  if (styling === undefined || pages === null) return null;
  const fallow = m.tools.fallow === undefined ? '' : ` · fallow ${m.tools.fallow}`;
  return {
    score: styling.score,
    grade: styling.grade,
    source: `of 100${fallow}`,
    penalties: (styling.penalties ?? []).map((p) => ({
      name: penaltyLabel(p.name),
      points: p.points,
    })),
    findings: stylingRows(styling, pages),
    pages,
    ...(pages.split === null ? {} : { href: STYLING_PAGES.href }),
  };
}

/** The workspace a repository path belongs to: the longest workspace path it sits under. */
export function ownerOf(m: Measurement, path: string) {
  const owners = m.workspaces.filter((ws) => holds(ws.path, path));
  return [...owners].sort((a, b) => b.path.length - a.path.length)[0];
}

/**
 * The hotspots folded into workspace → folder, as the board draws complexity by
 * folder: a file at a workspace's top level counts under `(root)`, and a folder's
 * tone is the heat of its densest file.
 */
export function complexityTree(m: Measurement): IcicleNode {
  const folders = new Map<string, Map<string, number[]>>();
  for (const h of m.health.hotspots) {
    const ws = ownerOf(m, h.path);
    const rest = ws === undefined ? h.path : h.path.slice(ws.path.length + 1);
    const parts = rest.split('/');
    const folder = parts.length > 1 ? String(parts[0]) : '(root)';
    const owner = ws?.name ?? '(root)';
    const byFolder = folders.get(owner) ?? new Map<string, number[]>();
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), h.complexity]);
    folders.set(owner, byFolder);
  }
  return {
    label: 'repository',
    detail: `${m.health.hotspots.length} hotspots by complexity density`,
    children: [...folders].map(([owner, byFolder]) => ({
      label: owner,
      children: [...byFolder].map(([folder, densities]) => ({
        label: folder,
        detail: `${densities.length} ${densities.length === 1 ? 'file' : 'files'}`,
        weight: sum(densities),
        tone: heat(Math.max(...densities)),
      })),
    })),
  };
}

/** Complexity density as the four heat steps the legend names. */
export function heat(density: number): IcicleTone {
  if (density < 0.05) return 'heat-1';
  if (density < 0.1) return 'heat-2';
  if (density < 0.15) return 'heat-3';
  return 'heat-4';
}

const TARGETS_SHOWN = 5;

type HotspotValue = Measurement['health']['hotspots'][number];

/** A labelled dot's label reads left of it when another labelled dot sits on its row to the right. */
function labelSide(h: HotspotValue, labelled: readonly HotspotValue[]): 'start' | 'end' {
  const crowded = labelled.some(
    (o) => o !== h && o.complexity === h.complexity && o.churn > h.churn,
  );
  return crowded ? 'start' : 'end';
}

function hotspotsOf(m: Measurement): Overview['hotspots'] {
  const { hotspots, refactorTargets } = m.health;
  const targeted = new Set(refactorTargets.map((t) => t.path));
  const base = (path: string) => String(path.split('/').at(-1));
  return {
    dots: hotspots.map((h) => ({
      path: base(h.path),
      churn: h.churn,
      complexity: h.complexity,
      hot: targeted.has(h.path),
      ...(targeted.has(h.path)
        ? {
            label: labelSide(
              h,
              hotspots.filter((o) => targeted.has(o.path)),
            ),
          }
        : {}),
    })),
    complexity: complexityTree(m),
    targets: targetViews(m, refactorTargets).slice(0, TARGETS_SHOWN),
    targetCount: refactorTargets.length,
    accepted: acceptedViews(m),
  };
}

/** An unmeasured workspace has no lines to size it by: each takes this share of the measured lines. */
const UNMEASURED_SLIVER = 0.02;

function coverageLeaf(
  ws: Measurement['workspaces'][number],
  sliver: number,
): IcicleNode | [] {
  const code = ws.dimensions.code;
  if (code.state === 'not-applicable') return [];
  if (code.state === 'unmeasured') {
    return { label: ws.name, detail: 'unmeasured', weight: sliver, tone: 'danger' };
  }
  const under = code.floor !== undefined && code.lines.pct < code.floor;
  return {
    label: ws.name,
    detail:
      code.floor === undefined
        ? `${code.lines.pct}%`
        : `${code.lines.pct}% · floor ${code.floor}`,
    weight: code.lines.total,
    tone: under ? 'warning' : 'success',
  };
}

function codeCoverageOf(m: Measurement): IcicleNode {
  const measured = m.workspaces.flatMap((ws) =>
    ws.dimensions.code.state === 'measured' ? [ws.dimensions.code] : [],
  );
  const lines = sum(measured.map((c) => c.lines.total));
  const withCode = m.workspaces.filter(
    (ws) => ws.dimensions.code.state !== 'not-applicable',
  );
  const sliver = Math.max(1, lines * UNMEASURED_SLIVER);
  const categories = ['apps', 'scripts', 'packages'] as const;
  return {
    label: 'repository',
    detail: `${kilo(lines)} lines · ${measured.length} of ${withCode.length} workspaces measure`,
    children: categories.flatMap((category) => {
      const children = withCode
        .filter((ws) => ws.category === category)
        .flatMap((ws) => coverageLeaf(ws, sliver));
      if (children.length === 0) return [];
      const own = sum(
        children.filter((c) => c.tone !== 'danger').map((c) => c.weight ?? 0),
      );
      return [
        {
          label: category,
          detail: own === 0 ? 'unmeasured' : `${kilo(own)} lines`,
          children,
        },
      ];
    }),
  };
}

/** `map` is the measured repository's feature map. */
export function overviewOf(
  m: Measurement,
  history: History,
  { map = FEATURE_MAP }: { map?: FeatureMap } = {},
): Overview {
  return {
    summary: summaryOf(m, history, map),
    coverage: coverageRows(m, history, map),
    metrics: metricRows(m, history, map),
    testPyramid: testPyramidOf(m),
    gapPills: gapPillsOf(m),
    stories: storiesOf(m),
    trend: trendSeries(history),
    health: healthOf(m, history),
    dead: deadOf(m),
    styling: stylingOf(m),
    hotspots: hotspotsOf(m),
    codeCoverage: codeCoverageOf(m),
    gaps: gapRows(m),
  };
}
