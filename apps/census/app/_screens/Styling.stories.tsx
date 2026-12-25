import { StylingKindScreen, StylingScreen } from '@/components/StylingScreen';
import { homeView } from '@/lib/home.ts';
import { STYLING_PAGES, type StylingKind } from '@/lib/styling-pages.ts';
import measurement from '../../fixtures/sample/measurement.json';
import history from '../../fixtures/sample/history.json';
import { inCensus } from './frame';
import { sampleOf } from './sample';

/**
 * `/dimension/health/styling`, every styling finding by priority and by kind, and
 * `/dimension/health/styling/[kind]`, one kind's findings with the prompt that
 * addresses each. Baselined, as a screen is, at both viewports.
 */
const meta = {
  title: 'Screens/Census/Styling',
  component: StylingScreen,
  parameters: {
    screen: {
      routes: ['/dimension/health/styling', '/dimension/health/styling/[kind]'],
    },
  },
};

export default meta;

/** The build's clock: the evening of 20 Nov 2026, the sample's day. */
const BUILT = Date.parse('2026-11-20T20:00:00.000Z');

const SAMPLE = homeView(
  sampleOf({
    measurement: JSON.stringify(measurement),
    history: JSON.stringify(history),
  }),
  BUILT,
);

export const Sample = {
  ...inCensus(SAMPLE, STYLING_PAGES.href),
  args: { view: SAMPLE },
};

const kindStory = (kind: StylingKind) => ({
  ...inCensus(SAMPLE, STYLING_PAGES.hrefOf(kind)),
  args: { view: SAMPLE },
  render: () => <StylingKindScreen view={SAMPLE} kind={kind} />,
});

/** Duplicate blocks: how often each is written, and its first place. */
export const DuplicateBlocks = kindStory('duplicate-blocks');

/** Complex selectors: one row a stylesheet, a long list folded. */
export const ComplexSelectors = kindStory('complex-selectors');

/** Unused classes: all to verify, with the file that builds each name. */
export const UnusedClasses = kindStory('unused-classes');
