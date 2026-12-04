import { FilteredDimension } from '@/components/Filtered';
import { HomeScreen } from '@/components/HomeScreen';
import { parseCommitted } from '@/lib/committed.ts';
import { homeView } from '@/lib/home.ts';
import { dimensionHref, type HomeFilter } from '@/lib/filter.ts';
import measurement from '../../fixtures/sample/measurement.json';
import history from '../../fixtures/sample/history.json';
import { inCensus } from './frame';

/**
 * `/`, census's front page, and `/dimension/[dimension]`, the same page kept to
 * one dimension (`Filtered`). Baselined, as a screen is, at both viewports.
 */
const meta = {
  title: 'Screens/Census/Home',
  component: HomeScreen,
  parameters: { screen: { routes: ['/', '/dimension/[dimension]'] } },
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
  parseCommitted({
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
 * dimension. The band shows Code pressed. Drawn through `FilteredDimension`,
 * the wrapper the page renders, with no `?category=` in the address.
 */
const CODE: HomeFilter = { dimension: 'code', category: null };

export const Filtered = {
  ...inCensus(SAMPLE, dimensionHref('code'), CODE),
  args: { view: SAMPLE },
  render: () => <FilteredDimension view={SAMPLE} dimension="code" />,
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
