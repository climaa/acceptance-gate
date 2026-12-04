import { parseCommitted } from '@/lib/committed.ts';
import { homeView } from '@/lib/home.ts';
import measurement from '../../fixtures/sample/measurement.json';
import history from '../../fixtures/sample/history.json';
import NotFound from '../not-found';
import { inCensus } from './frame';

/** The page an address no route answers gets (`app/not-found.tsx`). No route of
 *  its own to cover. Baselined, as a screen is, at both viewports. */
const meta = {
  title: 'Screens/Census/NotFound',
  component: NotFound,
  parameters: { screen: { routes: [] } },
};

export default meta;

/** The sample measurement, the evening it was taken, as the home's stories read it. */
const SAMPLE = homeView(
  parseCommitted({
    measurement: JSON.stringify(measurement),
    history: JSON.stringify(history),
  }),
  Date.parse('2026-11-20T20:00:00.000Z'),
);

export const Default = {
  ...inCensus(SAMPLE, '/no-such-page'),
};
