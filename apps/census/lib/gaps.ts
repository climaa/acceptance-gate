/**
 * The gap rules: what each dimension expected and did not find (CONTEXT.md, _gap_).
 *
 * Pure functions over what the measure step collected. A gap is derived, never
 * typed by hand, and its id is stable across measurements while the thing stays
 * missing, so an issue body can cite it. The census kinds are derived for every
 * measurement; the audit kinds (a function over the cognitive ceiling, a dead
 * file, an unused dependency, a duplicate block, an import cycle, a repository
 * with no acceptance suite) only for a measurement with a level. Any kind beyond
 * these is a decision, not a code change.
 *
 * Deliberately never a gap: a `not-applicable` dimension, any Health value outside
 * an audit (shown, never filed), a file under its floor but above zero (the floor
 * already gates it), and a file with no covered lines that its tests run as a
 * child process (`testedAsProcess`): it has a test, which vitest's own process
 * cannot measure.
 */
import { boardComplete, boardMissing } from './board-checks.ts';
import { mismatched } from './collect/tiles.ts';
import type { FallowReports } from './collect/health.ts';
import {
  exemptFromLoading,
  exemptFromMetadata,
  exemptFromMetadataBase,
  exemptFromStory,
  FEATURE_MAP,
  type FeatureMap,
} from './features.ts';
import { layoutShiftOf, shiftVerdict, worseOf } from './layout-shift.ts';
import { routeStateSubject } from './route-gap.ts';
import { paintVerdict, seconds, slowerOf } from './paint.ts';
import { openUnvisited } from './route-visits.ts';
import { counted, plural } from './words.ts';
import type {
  Gap,
  GapKind,
  PageMetadata,
  RouteMetadata,
  Workspace,
} from './measurement.ts';
import { holds } from './workspace-path.ts';

/** What a component or screen story can lack. */
export type StoryPart = 'story' | 'tile' | 'baseline';

/** Where a route's loading, error or not-found boundary comes from. */
export type BoundarySource = 'own' | 'inherited' | 'none';

/** The Visual subjects of one workspace that the dimension's counts cannot carry. */
export interface VisualSubjects {
  /** Each component or screen story, with the parts it lacks (empty when complete). */
  incomplete: readonly { storyId: string; missing: readonly StoryPart[] }[];
  /** Components no story renders, directly or through other components, by name. */
  unstoried: readonly string[];
  /** Each route and where its boundaries come from; no loading where the router has no loading file. */
  routes: readonly {
    route: string;
    loading?: BoundarySource;
    error: BoundarySource;
    notFound: BoundarySource;
  }[];
  /** An App Router app's metadata: kept here too, for a level that measures no Visual. */
  pageMetadata?: PageMetadata | undefined;
}

/** `<kind>:<workspace path>[:<subject>]`, the subject left out when it is the workspace. */
export function gapId(kind: GapKind, workspacePath: string, subject?: string): string {
  return subject === undefined
    ? `${kind}:${workspacePath}`
    : `${kind}:${workspacePath}:${subject}`;
}

type Draft = Omit<Gap, 'id' | 'workspace'> & { idSubject?: string };

function codeGaps(ws: Workspace): Draft[] {
  const code = ws.dimensions.code;
  if (code.state === 'unmeasured') {
    return [
      {
        dimension: 'code',
        kind: 'unmeasured-workspace',
        subject: ws.path,
        title: `${ws.name}: measure coverage`,
      },
    ];
  }
  if (code.state !== 'measured') return [];
  return code.files
    .filter(
      (file) => file.lines.total > 0 && file.lines.covered === 0 && !file.testedAsProcess,
    )
    .map((file) => ({
      dimension: 'code',
      kind: 'uncovered-file',
      subject: file.path,
      idSubject: file.path,
      title: `${ws.name}: ${file.path} has no test`,
    }));
}

const STATES = [
  ['loading', 'loading'],
  ['error', 'error'],
  ['notFound', 'not-found'],
] as const;

/**
 * Whether a route's missing state is a gap: always, except a loading state the
 * map declares the route deliberately without (`FeatureMap.noLoading`).
 */
const isRouteGap =
  (map: Pick<FeatureMap, 'noLoading'>, path: string, route: string) =>
  ([key]: (typeof STATES)[number]) =>
    key !== 'loading' || !exemptFromLoading(map, path, route);

function visualGaps(
  ws: Workspace,
  subjects: VisualSubjects,
  map: Pick<FeatureMap, 'noLoading' | 'noStory' | 'noMetadata' | 'noMetadataBase'>,
): Draft[] {
  const incomplete: Draft[] = subjects.incomplete
    .filter((story) => story.missing.length > 0)
    .map((story) => ({
      dimension: 'visual',
      kind: 'component-incomplete',
      subject: story.storyId,
      idSubject: story.storyId,
      title: `${story.storyId}: ${story.missing.map((part) => `no ${part}`).join(', ')}`,
    }));
  const unstoried: Draft[] = subjects.unstoried
    .filter((component) => !exemptFromStory(map, ws.path, component))
    .map((component) => ({
      dimension: 'visual',
      kind: 'story-missing',
      subject: component,
      idSubject: component,
      title: `${ws.name}: ${component} has no story`,
    }));
  const routes: Draft[] = subjects.routes.flatMap((route) =>
    STATES.filter(([key]) => route[key] === 'none')
      .filter(isRouteGap(map, ws.path, route.route))
      .map(([, state]) => ({
        dimension: 'visual' as const,
        kind: 'route-state-missing' as const,
        subject: routeStateSubject(route.route, state),
        idSubject: routeStateSubject(route.route, state),
        title: `${ws.name}: ${route.route} has no ${state} state`,
      })),
  );
  return [
    ...incomplete,
    ...unstoried,
    ...routes,
    ...metadataGaps(ws, subjects.pageMetadata, map),
    ...boardGaps(ws),
    ...tileGaps(ws),
    ...shiftGaps(ws),
    ...paintGaps(ws),
  ];
}

const metadataTitle = (route: RouteMetadata) =>
  route.source === 'inherited'
    ? `${route.route} has no metadata of its own, only what ${route.from} states`
    : `${route.route} has no metadata, in its page or a layout`;

/**
 * One gap per route whose page states no metadata, inherited or not, unless the map
 * says why (`FeatureMap.noMetadata`); and one for an app none of whose layouts sets
 * `metadataBase`, unless the map says why (`FeatureMap.noMetadataBase`).
 */
function metadataGaps(
  ws: Workspace,
  read: PageMetadata | undefined,
  map: Pick<FeatureMap, 'noMetadata' | 'noMetadataBase'>,
): Draft[] {
  if (read === undefined) return [];
  const routes: Draft[] = read.routes
    .filter(({ source }) => source !== 'own')
    .filter(({ route }) => !exemptFromMetadata(map, ws.path, route))
    .map((route) => ({
      dimension: 'visual',
      kind: 'metadata-missing',
      subject: route.route,
      idSubject: route.route,
      title: `${ws.name}: ${metadataTitle(route)}`,
    }));
  if (read.metadataBase || exemptFromMetadataBase(map, ws.path)) return routes;
  return [
    ...routes,
    {
      dimension: 'visual',
      kind: 'metadata-base-missing',
      subject: read.layout,
      title: `${ws.name}: no layout sets metadataBase`,
    },
  ];
}

/** What a board lacks, as a gap title says it; gap-prompt.ts reads a title back through it. */
export const BOARD_CHECK: Readonly<Record<string, string>> = {
  png: 'has no PNG',
  json: 'has no scale .json',
  tiles: 'has no tile map',
  console: 'is not in the console',
  screens: 'has a tile with no screen story',
};

/** One gap per owned board some check fails, naming the checks. */
function boardGaps(ws: Workspace): Draft[] {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured') return [];
  return (visual.boards ?? [])
    .filter((row) => !boardComplete(row))
    .map((row) => ({
      dimension: 'visual' as const,
      kind: 'board-incomplete' as const,
      subject: row.stem,
      idSubject: row.stem,
      title: `${ws.name}: ${row.stem} ${boardMissing(row)
        .map((check) => BOARD_CHECK[check])
        .join(', ')}`,
    }));
}

/** One gap per baselined variant whose screenshot no longer draws what its tile does. */
function tileGaps(ws: Workspace): Draft[] {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured') return [];
  return (visual.tileDistances ?? []).filter(mismatched).map((row) => ({
    dimension: 'visual' as const,
    kind: 'tile-mismatch' as const,
    subject: row.key,
    idSubject: row.key,
    title: `${row.key}: ${row.distance} % from its tile on ${row.board}`,
  }));
}

/** One gap per route some address of which shifts past the line, whatever their number. */
function shiftGaps(ws: Workspace): Draft[] {
  const shift = layoutShiftOf(ws);
  if (shift === undefined) return [];
  return shiftVerdict(shift).routes.flatMap(({ route, open }) => {
    const worst = open[0]?.shown;
    if (worst === undefined) return [];
    return [
      {
        dimension: 'visual' as const,
        kind: 'layout-shift' as const,
        subject: route,
        idSubject: route,
        title: `${ws.name}: ${route} shifts ${worseOf(worst.read).value} when responses arrive late`,
      },
    ];
  });
}

/** One gap per route some address of which paints its largest element past the line. */
function paintGaps(ws: Workspace): Draft[] {
  return paintVerdict(ws).flatMap(({ route, open }) => {
    const slowest = open[0]?.shown;
    if (slowest === undefined) return [];
    const { value, viewport } = slowerOf(slowest.read);
    return [
      {
        dimension: 'visual' as const,
        kind: 'slow-paint' as const,
        subject: route,
        idSubject: route,
        title: `${ws.name}: ${route} paints its largest element in ${seconds(value)} on ${viewport}`,
      },
    ];
  });
}

const unvisitedGaps = (ws: Workspace, map: Pick<FeatureMap, 'noScenario'>): Draft[] =>
  openUnvisited(ws, map).map((route) => ({
    dimension: 'acceptance',
    kind: 'route-unvisited',
    subject: route,
    idSubject: route,
    title: `${ws.name}: no scenario visits ${route}`,
  }));

function acceptanceGaps(
  ws: Workspace,
  deployed: ReadonlySet<string>,
  audit: AuditInputs | undefined,
  map: Pick<FeatureMap, 'noScenario'>,
  leftToParent: ReadonlySet<string>,
): Draft[] {
  const acceptance = ws.dimensions.acceptance;
  if (!deployed.has(ws.path)) return [];
  if (audit !== undefined && !audit.suite) {
    return [
      {
        dimension: 'acceptance',
        kind: 'acceptance-missing',
        subject: ws.path,
        title: `${ws.name}: no acceptance suite`,
      },
    ];
  }
  if (acceptance.state !== 'measured') return [];
  const notRun: Draft[] = (acceptance.notRun ?? []).map(({ file, scenarios }) => ({
    dimension: 'acceptance',
    kind: 'scenario-not-run',
    subject: file,
    idSubject: file,
    title: `${ws.name}: ${counted(scenarios.length, 'scenario')} of ${file} ${plural(scenarios.length, 'is', 'are')} run by no lane`,
  }));
  if (acceptance.scenarios > 0) return [...notRun, ...unvisitedGaps(ws, map)];
  // The parent's scenario checks this app's code (lib/core-packages.ts): no copy is asked for.
  if (leftToParent.has(ws.path)) return notRun;
  return [
    {
      dimension: 'acceptance',
      kind: 'app-unvisited',
      subject: ws.path,
      title: `${ws.name}: no acceptance scenario`,
    },
    ...notRun,
  ];
}

/** The scenarios behind a `scenario-not-run` gap, which its title only counts; none for any other kind. */
export function notRunScenarios(
  ws: Workspace,
  gap: Pick<Gap, 'kind' | 'subject'>,
): string[] {
  const acceptance = ws.dimensions.acceptance;
  if (gap.kind !== 'scenario-not-run' || acceptance.state !== 'measured') return [];
  return acceptance.notRun?.find(({ file }) => file === gap.subject)?.scenarios ?? [];
}

/**
 * What the audit kinds read: fallow's reports (lib/collect/health.ts names each
 * path), or the same lists built from the Python tools' (lib/collect/python-health.ts).
 */
export interface HealthReports {
  complexity: FallowReports['complexity'];
  dead: Pick<
    FallowReports['dead'],
    | 'unused_files'
    | 'unused_dependencies'
    | 'unused_dev_dependencies'
    | 'unused_optional_dependencies'
    | 'circular_dependencies'
  >;
  dupesMild: Pick<FallowReports['dupesMild'], 'clone_groups'>;
}

/**
 * What the audit kinds need, passed by the measure step. `level` is the
 * measurement's: without one, no audit kind is derived. `suite` says whether the
 * repository has an acceptance suite at all.
 */
export interface AuditInputs {
  level: number | undefined;
  reports: HealthReports;
  suite: boolean;
}

/** The cognitive complexity a function may reach (`scripts/complexity-gate.mjs`). */
const CEILING = 20;

/** A repo-relative path as its workspace names it. */
type Local = (path: string) => string;

/** One fallow finding: the repo-relative path that files it, and its gap in a workspace's words. */
type Finding = { at: string; draft: (local: Local) => Draft };

const health = (kind: GapKind, subject: string, title: string): Draft => ({
  dimension: 'health',
  kind,
  subject,
  idSubject: subject,
  title,
});

function overCeiling(f: HealthReports['complexity']['findings'][number]): Finding {
  return {
    at: f.path,
    draft: (local) =>
      health(
        'over-ceiling',
        `${local(f.path)}:${f.name}`,
        `${local(f.path)} ${f.name} is over the complexity ceiling (${f.cognitive})`,
      ),
  };
}

function deadFile({ path }: { path: string }): Finding {
  return {
    at: path,
    draft: (local) =>
      health('dead-file', local(path), `${local(path)} is never imported`),
  };
}

/** Filed by the package.json that declares it: `package.json` in its own workspace. */
function unusedDependency(d: { package_name: string; path: string }): Finding {
  return {
    at: d.path,
    draft: (local) =>
      health(
        'unused-dependency',
        `${local(d.path)}:${d.package_name}`,
        `${d.package_name} is declared and never imported`,
      ),
  };
}

type CloneGroup = HealthReports['dupesMild']['clone_groups'][number];

/** Filed at its first instance in reading order, by file and then line; none when it has no instance. */
function duplicateBlock(group: CloneGroup): Finding[] {
  const [first] = [...group.instances].sort(
    (a, b) => a.file.localeCompare(b.file) || a.start_line - b.start_line,
  );
  if (first === undefined) return [];
  const copies = `${group.instances.length} copies of ${group.line_count} lines`;
  return [
    {
      at: first.file,
      draft: (local) => {
        const where = `${local(first.file)}:${first.start_line}`;
        return health('duplicate-block', where, `${copies}, first at ${where}`);
      },
    },
  ];
}

/** Read from its lexically smallest file, so one cycle has one id however fallow turns it. */
function cycle({ files }: { files: readonly string[] }): Finding[] {
  const smallest = [...files].sort()[0];
  if (smallest === undefined) return [];
  const start = files.indexOf(smallest);
  const turned = [...files.slice(start), ...files.slice(0, start)];
  return [
    {
      at: smallest,
      draft: (local) => {
        const shown = turned.map(local);
        return health('cycle', shown.join('>'), `import cycle ${shown.join(' > ')}`);
      },
    },
  ];
}

/** Every finding the audit kinds file, in kind order and, within one, fallow's. */
function findingsOf({ complexity, dead, dupesMild }: HealthReports): Finding[] {
  return [
    ...complexity.findings.filter((f) => f.cognitive > CEILING).map(overCeiling),
    ...dead.unused_files.map(deadFile),
    ...[
      ...dead.unused_dependencies,
      ...dead.unused_dev_dependencies,
      ...dead.unused_optional_dependencies,
    ].map(unusedDependency),
    ...dupesMild.clone_groups.flatMap(duplicateBlock),
    ...dead.circular_dependencies.flatMap(cycle),
  ];
}

/** The workspace path a finding is filed under: the longest holding it, `.` holding the rest. */
type Owner = (path: string) => string | undefined;

function ownerAmong(workspaces: readonly Pick<Workspace, 'path'>[]): Owner {
  const depth = (wsPath: string) => (wsPath === '.' ? 0 : wsPath.length);
  const paths = workspaces.map((ws) => ws.path).sort((a, b) => depth(b) - depth(a));
  return (path) => paths.find((wsPath) => holds(wsPath, path));
}

/** A repeated id gets `#2`, `#3`… in order, so two findings never share one. */
function distinct(drafts: readonly Draft[]): Draft[] {
  const seen = new Map<string, number>();
  return drafts.map((draft) => {
    const key = `${draft.kind}:${draft.idSubject}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return n === 1 ? draft : { ...draft, idSubject: `${draft.idSubject}#${n}` };
  });
}

/**
 * The Health gaps fallow's reports file under one workspace: a function over the
 * ceiling, a dead file, an unused dependency, a duplicate block and an import
 * cycle, each filed under the workspace `owner` says holds it. A path the
 * workspace holds is named relative to it; another, as the repository names it.
 */
function healthGaps(reports: HealthReports, ws: Workspace, owner: Owner): Draft[] {
  const local: Local = (path) =>
    ws.path === '.' || !holds(ws.path, path) ? path : path.slice(ws.path.length + 1);
  return distinct(
    findingsOf(reports)
      .filter((finding) => owner(finding.at) === ws.path)
      .map((finding) => finding.draft(local))
      .map((draft) => ({ ...draft, title: `${ws.name}: ${draft.title}` })),
  );
}

const NO_SUBJECTS: VisualSubjects = { incomplete: [], unstoried: [], routes: [] };

/**
 * Every gap in the given workspaces, in workspace order and, within one, Code →
 * Visual → Acceptance → Health. `subjects` is keyed by workspace path; a
 * workspace missing from it has no Visual subjects to judge. `map` says which
 * workspaces are deployed apps: this repository's unless another's is given.
 * A loading state the map declares a route without on purpose is no gap, nor is
 * a story the map declares a component without, nor metadata it says why a route
 * does without, nor a `metadataBase` it says why an app does without.
 * `audit` brings the audit kinds, and only when its `level` is set.
 * `acceptanceLeftToParent` names the paths whose scenario this repository holds
 * for a child (lib/core-packages.ts): none of them opens an `app-unvisited` gap.
 */
export function deriveGaps(
  workspaces: readonly Workspace[],
  subjects: Readonly<Record<string, VisualSubjects>>,
  map: FeatureMap = FEATURE_MAP,
  audit?: AuditInputs,
  acceptanceLeftToParent: readonly string[] = [],
): Gap[] {
  const deployed = new Set(Object.values(map.apps));
  const leftToParent = new Set(acceptanceLeftToParent);
  const audited = audit?.level === undefined ? undefined : audit;
  const owner = ownerAmong(workspaces);
  return workspaces.flatMap((ws) =>
    [
      ...codeGaps(ws),
      ...visualGaps(ws, subjects[ws.path] ?? NO_SUBJECTS, map),
      ...acceptanceGaps(ws, deployed, audited, map, leftToParent),
      ...(audited === undefined ? [] : healthGaps(audited.reports, ws, owner)),
    ].map(({ idSubject, ...draft }) => ({
      id: gapId(draft.kind, ws.path, idSubject),
      workspace: ws.name,
      ...draft,
    })),
  );
}
