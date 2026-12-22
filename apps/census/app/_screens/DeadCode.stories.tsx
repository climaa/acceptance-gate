import { DeadCodeScreen, DeadKindScreen } from '@/components/DeadCodeScreen';
import { DEAD_CODE_HREF, deadKindHref } from '@/lib/dead-code-pages.ts';
import { homeView } from '@/lib/home.ts';
import measurement from '../../fixtures/sample/measurement.json';
import history from '../../fixtures/sample/history.json';
import { inCensus } from './frame';
import { sampleOf } from './sample';

/**
 * `/dimension/health/dead-code`, every kind of dead code by priority and by kind,
 * and `/dimension/health/dead-code/[kind]`, one kind's findings with the prompt
 * that addresses each. Baselined, as a screen is, at both viewports.
 */
const meta = {
  title: 'Screens/Census/DeadCode',
  component: DeadCodeScreen,
  parameters: {
    screen: {
      routes: ['/dimension/health/dead-code', '/dimension/health/dead-code/[kind]'],
    },
  },
};

export default meta;

/** The build's clock: the evening of 20 Nov 2026, the sample's day. */
const BUILT = Date.parse('2026-11-20T20:00:00.000Z');

const viewOf = (health: object) =>
  homeView(
    sampleOf({
      measurement: JSON.stringify({ ...measurement, health }),
      history: JSON.stringify(history),
    }),
    BUILT,
  );

const SAMPLE = viewOf(measurement.health);

export const Sample = {
  ...inCensus(SAMPLE, DEAD_CODE_HREF),
  args: { view: SAMPLE },
};

/** A repository with nothing dead: the pie is one solid circle and no row opens a page. */
const CLEAN = viewOf({
  ...measurement.health,
  dead: {
    ...measurement.health.dead,
    files: 0,
    exports: 0,
    types: 0,
    unlistedDeps: 0,
    cycles: 0,
  },
  deadCode: { files: [], exports: [], types: [], unlistedDeps: [], cycles: [] },
});

export const None = {
  ...inCensus(CLEAN, DEAD_CODE_HREF),
  args: { view: CLEAN },
};

/** Exports: what nothing uses apart from the surplus exports, a long list folded. */
export const Exports = {
  ...inCensus(SAMPLE, deadKindHref('exports')),
  args: { view: SAMPLE },
  render: () => <DeadKindScreen view={SAMPLE} kind="exports" />,
};

/** Files: one row a folder, with why each is in doubt. */
export const Files = {
  ...inCensus(SAMPLE, deadKindHref('files')),
  args: { view: SAMPLE },
  render: () => <DeadKindScreen view={SAMPLE} kind="files" />,
};
