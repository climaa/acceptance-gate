// One workspace's Visual, and what is laid over it once it is measured.
import { workspaceBoards } from '../../lib/collect/boards.ts';
import { mayShift } from '../../lib/collect/may-shift.ts';
import { pageMetadata } from '../../lib/collect/page-metadata.ts';
import { routerFiles, within } from '../../lib/collect/router-files.ts';
import { exportsErrorBoundary } from '../../lib/collect/routes.ts';
import { screenStates } from '../../lib/collect/screen-states.ts';
import { tileRows } from '../../lib/collect/tiles.ts';
import {
  UI_PACKAGES,
  appComponents,
  appModules,
  appVisual,
  storyParts,
  uiVisual,
} from '../../lib/collect/visual.ts';
import { noStoryField } from '../../lib/features.ts';
import { notApplicable, unmeasured } from './values.mjs';
import { frameworkOfWorkspace, isPython } from './workspaces.mjs';

/** A source file the walk from a screen story can reach. */
const MODULE_FILE = /\.(tsx|ts|mts|jsx|js|mjs)$/;

const NO_SUBJECTS = { incomplete: [], unstoried: [], routes: [] };

/** The workspace's screen states, read by the collector its framework calls for. */
export function screenStatesOf(ctx, ws) {
  const framework = frameworkOfWorkspace(ctx, ws);
  const app = routerFiles(ctx.tracked(ws.path), ws.path, 'app');
  const errorBoundaries =
    framework === 'expo'
      ? new Set(app.files.filter((f) => exportsErrorBoundary(ctx.readSource(app.at, f))))
      : new Set();
  return screenStates(framework, {
    app: app.files,
    pages:
      framework === 'next'
        ? routerFiles(ctx.tracked(ws.path), ws.path, 'pages').files
        : [],
    errorBoundaries,
  });
}

export function visualDimension(ctx, ws, stories, sources) {
  const own = stories.filter((s) => s.file.startsWith(`${ws.path}/`));
  const parts = storyParts(own, sources.tiled, sources.baselined);
  if (UI_PACKAGES.includes(ws.path)) {
    const ui = uiVisual(
      ctx.tracked(ws.path),
      stories,
      sources.tiled,
      sources.baselined,
      sources.imports,
      sources.boards,
      sources.links,
      sources.drifted,
    );
    return {
      value: { ...ui.value, ...noStoryField(ctx.config, ws.path, ui.unstoried) },
      subjects: { ...NO_SUBJECTS, incomplete: parts, unstoried: ui.unstoried },
    };
  }
  if (ws.path === ctx.config.storybook) {
    return {
      value: notApplicable('visual', 'Renders the stories; owns none'),
      subjects: NO_SUBJECTS,
    };
  }
  const appFiles = ctx
    .tracked(`${ws.path}/app`)
    .map((f) => f.slice(`${ws.path}/app/`.length));
  const files = ctx.tracked(ws.path).filter((f) => f.endsWith('.tsx'));
  if (appFiles.length === 0 && files.length === 0) {
    return {
      value: notApplicable('visual', 'No components'),
      subjects: NO_SUBJECTS,
    };
  }
  const states = screenStatesOf(ctx, ws);
  const { routes: appRoutes, ...otherRouters } = states.value;
  const read = (path) => ({ path, source: ctx.readSource(path) });
  const components = appComponents(files.map(read));
  const modules = appModules(
    ctx
      .tracked(ws.path)
      .filter((f) => MODULE_FILE.test(f))
      .map(read),
  );
  const app = appVisual(ws.path, {
    components,
    imports: sources.imports,
    modules,
    stories,
    tiled: sources.tiled,
    boards: sources.boards,
    links: sources.links,
    baselined: sources.baselined,
    drifted: sources.drifted,
    ...(appRoutes === undefined ? {} : { routes: appRoutes }),
  });
  return {
    value: {
      ...app.value,
      ...otherRouters,
      ...noStoryField(ctx.config, ws.path, app.unstoried),
    },
    subjects: { incomplete: parts, unstoried: app.unstoried, routes: states.routes },
  };
}

/**
 * Visual where no Storybook was built, because the level builds none or the
 * repository has none: unmeasured, but a workspace's routes are still read from
 * its file names by its framework's collector, so a route with no loading, error
 * or not-found state is still a gap.
 */
export function unbuiltVisual(ctx, ws) {
  // A Python workspace renders no component and has no route file a collector reads.
  if (isPython(ws))
    return {
      value: notApplicable('visual', 'No components'),
      subjects: NO_SUBJECTS,
    };
  return {
    value: unmeasured(
      'visual',
      ctx.stages.storybook
        ? 'The repository has no Storybook'
        : `Level ${ctx.level} builds no Storybook`,
    ),
    subjects: {
      ...NO_SUBJECTS,
      routes: screenStatesOf(ctx, ws).routes,
    },
  };
}

/** The value with the distances of the workspace's own variants, when it is measured and has any. */
export function withTileDistances(value, ws, stories, scores) {
  if (value.state !== 'measured') return value;
  const own = new Set(
    stories.filter((s) => s.file.startsWith(`${ws.path}/`)).map((s) => s.id),
  );
  const rows = tileRows(scores, own);
  return rows.length === 0 ? value : { ...value, tileDistances: rows };
}

/** The value with how much the app's pages shift, when it is measured and the stage read it. */
export function withLayoutShift(value, ws, shifts) {
  const layoutShift = shifts.get(ws.path);
  if (value.state !== 'measured' || layoutShift === undefined) return value;
  return { ...value, layoutShift };
}

/** The value with the workspace's boards, when it is measured and owns any. */
export function withBoards(value, ws, boards) {
  if (value.state !== 'measured') return value;
  const rows = workspaceBoards(ws.path, boards);
  return rows.length === 0 ? value : { ...value, boards: rows };
}

/**
 * The value with the lines of the workspace's source that may shift a page, when it
 * is measured: read from the files alone, so with no serve entry, browser or stage.
 */
export function withMayShift(ctx, value, ws) {
  if (value.state !== 'measured') return value;
  const root = within(ws.path, '');
  const files = ctx.tracked(ws.path).map((file) => file.slice(root.length));
  const read = (file) => ctx.readSource(ws.path, file);
  return { ...value, mayShift: mayShift(files, read) };
}

/**
 * Where a Next.js workspace's routes take their metadata from, read from the source of
 * its pages and layouts; `undefined` for any other workspace.
 */
export function pageMetadataOf(ctx, ws) {
  if (isPython(ws) || frameworkOfWorkspace(ctx, ws) !== 'next') return undefined;
  const app = routerFiles(ctx.tracked(ws.path), ws.path, 'app');
  const read = (file) => ctx.readSource(app.at, file);
  return pageMetadata(app.files, read, app.at.slice(within(ws.path, '').length));
}

/** The value with its app's metadata, when it is measured and the app has any route. */
export function withPageMetadata(value, metadata) {
  if (value.state !== 'measured' || metadata === undefined) return value;
  return { ...value, pageMetadata: metadata };
}
