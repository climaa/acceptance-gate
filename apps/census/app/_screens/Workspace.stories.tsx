import { WorkspaceScreen } from '@/components/WorkspaceScreen';
import { NO_STORY } from '@/lib/features.ts';
import { homeView } from '@/lib/home.ts';
import type { Measurement } from '@/lib/measurement.ts';
import { workspaceView } from '@/lib/workspace.ts';
import measurement from '../../fixtures/sample/measurement.json';
import history from '../../fixtures/sample/history.json';
import { inCensus } from './frame';
import { withFrameworks } from './frameworks';
import { withLayoutShift } from './layout-shift';
import { withPageMetadata } from './page-metadata';
import { sampleOf } from './sample';
import { withWebVitals } from './web-vitals';

/** `/[workspace]`: one workspace, detailed. Baselined, as a screen is, at both viewports. */
const meta = {
  title: 'Screens/Census/Workspace',
  component: WorkspaceScreen,
  parameters: { screen: { routes: ['/[workspace]'] } },
};

export default meta;

/** The sample measurement read as the build reads it, through the validators. */
const committed = sampleOf({
  measurement: JSON.stringify(measurement),
  history: JSON.stringify(history),
});

/** The build's clock: the evening of 20 Nov 2026, the sample's day, as the home's stories. */
const FRAME = homeView(committed, Date.parse('2026-11-20T20:00:00.000Z'));

const pageOf = (slug: string, m: Measurement = committed.measurement) => {
  const view = workspaceView(m, slug, committed.map);
  if (view === null) throw new Error(`the sample has no workspace at /${slug}`);
  return view;
};

/** `@gate/ui`: every dimension that applies measured, its files drawn three ways. */
export const Sample = {
  ...inCensus(FRAME, '/ui'),
  args: { view: pageOf('ui') },
};

/** `@gate/blog`: Code not measured, and why; its screens without a tile. */
export const Unmeasured = {
  ...inCensus(FRAME, '/blog'),
  args: { view: pageOf('blog') },
};

/**
 * The sample with `04-templates` exported but left out of the console's lists, and
 * the gap that opens: what the Boards table and its state filter are for.
 */
function withBoardOutOfConsole(m: Measurement): Measurement {
  const STEM = '04-templates';
  return {
    ...m,
    workspaces: m.workspaces.map((ws) => {
      const visual = ws.dimensions.visual;
      if (ws.path !== 'packages/ui' || visual.state !== 'measured') return ws;
      const boards = visual.boards?.map((row) =>
        row.stem === STEM ? { ...row, console: false } : row,
      );
      return { ...ws, dimensions: { ...ws.dimensions, visual: { ...visual, boards } } };
    }),
    gaps: [
      ...m.gaps,
      {
        id: `board-incomplete:packages/ui:${STEM}`,
        dimension: 'visual',
        workspace: '@gate/ui',
        kind: 'board-incomplete',
        subject: STEM,
        title: `@gate/ui: ${STEM} is not in the console`,
      },
    ],
  };
}

/** `@gate/ui` with one board not wired into the console: its gap, its ✕ and the filter. */
export const BoardsIncomplete = {
  ...inCensus(FRAME, '/ui'),
  args: { view: pageOf('ui', withBoardOutOfConsole(committed.measurement)) },
};

/**
 * The sample with three apps that are not on the App Router (`frameworks.ts`):
 * each one's page carries its own framework's Screen states card after its gaps,
 * with its own routes alone.
 */
const FRAMEWORKS = withFrameworks(committed);
const FRAMEWORKS_FRAME = homeView(FRAMEWORKS, Date.parse('2026-11-20T20:00:00.000Z'));

/** `web`, a Pages Router app: its card, 8 routes, and the 8 without an error page. */
export const PagesRouter = {
  ...inCensus(FRAMEWORKS_FRAME, '/web'),
  args: { view: pageOf('web', FRAMEWORKS.measurement) },
};

/** `mobile`, an Expo Router app: its card, 4 screens, one with its own error boundary. */
export const ExpoRouter = {
  ...inCensus(FRAMEWORKS_FRAME, '/mobile'),
  args: { view: pageOf('mobile', FRAMEWORKS.measurement) },
};

/** `legacy`, a Vite single-page app: its card, saying nothing could be read. */
export const Spa = {
  ...inCensus(FRAMEWORKS_FRAME, '/legacy'),
  args: { view: pageOf('legacy', FRAMEWORKS.measurement) },
};

/** The sample with the one hidden coupling of the acceptance suite that is accepted. */
const ACCEPTED: Measurement = {
  ...committed.measurement,
  health: {
    ...committed.measurement.health,
    acceptedCouplings: [
      {
        paths: [
          'apps/e2e/steps/acceptance/fixtures.ts',
          'apps/e2e/scripts/suite-integrity.mjs',
        ],
        reason:
          'A new acceptance scenario adds its fixture and raises the expected count, which is written by hand on purpose.',
      },
    ],
  },
};

/** `@gate/e2e` with the archive button of its refactor targets pressed: the pair and why. */
export const AcceptedCouplings = {
  ...inCensus(FRAME, '/e2e'),
  args: { view: pageOf('e2e', ACCEPTED), acceptedOpen: true },
};

/** Four of visual-diff-ui's exempt components, named so that exempting one more moves no pixel here. */
const EXEMPT = ['SetContents', 'ReportContents', 'ComparisonContents', 'ShotContents'];

/** The sample with those recorded, as `census:measure` writes them. */
const EXEMPTED: Measurement = {
  ...committed.measurement,
  workspaces: committed.measurement.workspaces.map((ws) => {
    const visual = ws.dimensions.visual;
    if (ws.path !== 'apps/visual-diff-ui' || visual.state !== 'measured') return ws;
    const noStory = EXEMPT.map((component) => ({
      component,
      reason: NO_STORY[ws.path]![component]!,
    }));
    return { ...ws, dimensions: { ...ws.dimensions, visual: { ...visual, noStory } } };
  }),
};

/** `@gate/visual-diff-ui` with the archive button of its gaps pressed: each component and why. */
export const AllowedExceptions = {
  ...inCensus(FRAME, '/visual-diff-ui'),
  args: { view: pageOf('visual-diff-ui', EXEMPTED), acceptedOpen: true },
};

/**
 * The sample with the blog's layout shift measured (`layout-shift.ts`). The frame is
 * read from the same measurement, so the sidebar counts the gaps the page lists.
 */
const SHIFTED = withLayoutShift(committed);
const SHIFTED_FRAME = homeView(SHIFTED, Date.parse('2026-11-20T20:00:00.000Z'));

/** `@gate/blog` with its Layout shift card: a row per state, its fold closed. */
export const LayoutShift = {
  ...inCensus(SHIFTED_FRAME, '/blog'),
  args: { view: pageOf('blog', SHIFTED.measurement) },
};

/** The sample with the blog's metadata read from its files (`page-metadata.ts`). */
const DESCRIBED = withPageMetadata(committed);
const DESCRIBED_FRAME = homeView(DESCRIBED, Date.parse('2026-11-20T20:00:00.000Z'));

/** `@gate/blog` with its Metadata card: every source, its fold closed, no `metadataBase`. */
export const Metadata = {
  ...inCensus(DESCRIBED_FRAME, '/blog'),
  args: { view: pageOf('blog', DESCRIBED.measurement) },
};

/** The sample with the blog's largest paints read beside its layout shift (`web-vitals.ts`). */
const VITALS = withWebVitals(committed);
const VITALS_FRAME = homeView(VITALS, Date.parse('2026-11-20T20:00:00.000Z'));

/** `@gate/blog` with its Web vitals card: two figures a route, its fold closed. */
export const WebVitals = {
  ...inCensus(VITALS_FRAME, '/blog'),
  args: { view: pageOf('blog', VITALS.measurement) },
};
