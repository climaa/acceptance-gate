import type { Meta, StoryObj } from '@storybook/react';

import consoleDark from './fixtures/manual-console-dark.jpg';
import consoleLight from './fixtures/manual-console-light.jpg';
import { TourStep } from './TourStep';

/**
 * The fixture still, copied from `designs/assets/` where 03-organisms fills its
 * tiles from: the console's home once per theme at 1280 × 820. A copy rather than
 * the manual's own capture, so a fresh capture of the console never moves these
 * baselines.
 */
const CONSOLE = {
  light: consoleLight.src,
  dark: consoleDark.src,
  width: 1280,
  height: 820,
  alt: 'The visual-diff console: three screenshot sets with their sha, branch, date and story count, a form to start a job, and two reports.',
};

/** A tour lists its steps in an ordered list; the step is one of its items. */
const TOUR_LIST = { margin: 0, padding: 0 };

const meta: Meta<typeof TourStep> = {
  title: 'Organisms/TourStep',
  component: TourStep,
  args: {
    number: 1,
    title: 'Open the console',
    lede: 'It opens on what has been photographed so far: a row per screenshot set, carrying the commit and branch behind it and how many stories it holds. This instance is deployed, so every set is a committed sample and nothing you do can change one.',
    still: CONSOLE,
    // The console still's three callouts, as StillFigure's Default places them.
    callouts: [
      {
        label: 'One row per screenshot set',
        box: { x: 35, y: 236, width: 572, height: 66 },
      },
      {
        label: 'The commit and branch behind each set',
        box: { x: 129, y: 194, width: 70, height: 230 },
      },
      {
        label: 'How many stories it holds',
        box: { x: 363, y: 194, width: 60, height: 230 },
      },
    ],
    scenario: 'The console lists the screenshot sets',
    steps: [
      { keyword: 'When', meaning: 'Action', text: 'I visit the console' },
      {
        keyword: 'Then',
        meaning: 'Outcome',
        text: 'I see each screenshot set with its branch, story count and size',
      },
      {
        keyword: 'And',
        meaning: 'Conjunction',
        text: 'a set captured from a dirty tree is marked as dirty',
      },
    ],
    href: '#console',
    action: 'See the sets',
    // The phone's window: 358 px of column less the card's 16 px each side.
    crop: { width: 326, height: 208 },
  },
  decorators: [
    (Story) => (
      <ol style={TOUR_LIST}>
        <Story />
      </ol>
    ),
  ],
};

export default meta;

type Story = StoryObj<typeof TourStep>;

/** The console's first tour step read in full, the checked block open. */
export const Default: Story = {};

/** The checked block folded to its label: a disclosure the reader opens. */
export const CheckedCollapsed: Story = {
  args: { folded: true },
};
