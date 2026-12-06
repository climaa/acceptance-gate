import { DimensionScreen } from '@/components/DimensionScreen';
import { HomeScreen } from '@/components/HomeScreen';
import { homeView } from '@/lib/home.ts';
import { categoryHref, dimensionHref } from '@/lib/filter.ts';
import measurement from '../../fixtures/sample/measurement.json';
import history from '../../fixtures/sample/history.json';
import { inCensus } from './frame';
import { withFrameworks } from './frameworks';
import { sampleOf } from './sample';

/**
 * `/`, census's front page; `/dimension/[dimension]`, the same page kept to one
 * dimension (`Filtered`); and `/category/[category]`, the same page built from
 * one category's workspaces (`Category`), which is also what a dimension's page
 * of a category is made of. Baselined, as a screen is, at both viewports.
 */
const meta = {
  title: 'Screens/Census/Home',
  component: HomeScreen,
  parameters: {
    screen: {
      routes: [
        '/',
        '/dimension/[dimension]',
        '/category/[category]',
        '/dimension/[dimension]/category/[category]',
      ],
    },
  },
};

export default meta;

/** Nothing committed: what a repository shows before its first
 *  `pnpm census:measure`. The clock is unread, since nothing is dated. */
const EMPTY = homeView({ state: 'empty' }, 0);

export const Empty = {
  ...inCensus(EMPTY, '/'),
  args: { view: EMPTY },
};

/** The sample measurement read as the build reads it, through the validators. */
const committed = (over: { commit?: string; measuredAt?: string } = {}) =>
  sampleOf({
    measurement: JSON.stringify({ ...measurement, ...over }),
    history: JSON.stringify(history),
  });

/** The build's clock for both measured stories: the evening of 20 Nov 2026, the sample's day. */
const BUILT = Date.parse('2026-11-20T20:00:00.000Z');

/** `fixtures/sample/`, measured the day the page was built. */
const SAMPLE = homeView(committed(), BUILT);

export const Sample = {
  ...inCensus(SAMPLE, '/'),
  args: { view: SAMPLE },
};

/**
 * `/dimension/code`: Code's own page. Its coverage row, its metrics and its
 * series, the one card that is Code's alone, and its gaps; nothing of another
 * dimension. The band shows Code pressed.
 */
export const Filtered = {
  ...inCensus(SAMPLE, dimensionHref('code')),
  args: { view: SAMPLE },
  render: () => <DimensionScreen view={SAMPLE} dimension="code" />,
};

/**
 * `/category/apps`: the home over the apps alone. The band shows apps pressed
 * and counts their gaps, the sidebar lists them, and the cards the measurement
 * holds for the repository alone (the pyramid, the trend, code health) are gone.
 */
const APPS_VIEW = homeView(committed(), BUILT, 'apps');

export const Category = {
  ...inCensus(APPS_VIEW, categoryHref('apps')),
  args: { view: APPS_VIEW, category: 'apps' },
};

/** The same figures measured 21 days before the build, past the 14-day limit. The
 *  history is the sample's: only the measurement's own commit and date move. */
const STALE = homeView(
  committed({
    commit: '39c9294e1d7a5b3f2c8e6a4d0b9f7e5c3a1d8b6f',
    measuredAt: '2026-10-30T17:42:00.000Z',
  }),
  BUILT,
);

export const Stale = {
  ...inCensus(STALE, '/'),
  args: { view: STALE },
};

/** The sample with its Summary opened: at desktop width the card leaves the
 *  title's side for the full width under it. Narrower, it is already open. */
export const SummaryOpen = {
  ...inCensus(SAMPLE, '/'),
  args: { view: SAMPLE, summaryOpen: true },
};

/**
 * `/dimension/visual` of a repository serving three frameworks besides the App
 * Router: a Pages Router app, an Expo Router app and a Vite single-page app. Each
 * framework has its own Screen states card, with its mark; the Pages Router and
 * Expo Router cards side by side from 1280 px, the SPA's alone under them.
 */
const FRAMEWORKS = homeView(withFrameworks(committed()), BUILT);

export const Frameworks = {
  ...inCensus(FRAMEWORKS, dimensionHref('visual')),
  args: { view: FRAMEWORKS },
  render: () => <DimensionScreen view={FRAMEWORKS} dimension="visual" />,
};
