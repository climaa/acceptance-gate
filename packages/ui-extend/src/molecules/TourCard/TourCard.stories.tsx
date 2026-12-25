import type { Meta, StoryObj } from '@storybook/react';

import consoleDark from './fixtures/manual-console-dark.jpg';
import consoleLight from './fixtures/manual-console-light.jpg';
import { TourCard } from './TourCard';

/**
 * The fixture poster, copied from `designs/assets/` where 02-molecules fills the
 * tile from: the console's home once per theme at 1280 × 820. A copy rather than
 * the manual's own capture, so a fresh capture of the console never moves this
 * baseline.
 */
const POSTER = {
  light: consoleLight.src,
  dark: consoleDark.src,
  width: 1280,
  height: 820,
  alt: 'The visual-diff console: three screenshot sets with their sha, branch, date and story count, a form to start a job, and two reports.',
};

const meta: Meta<typeof TourCard> = {
  title: 'Molecules/TourCard',
  component: TourCard,
};

export default meta;

type Story = StoryObj<typeof TourCard>;

/** The console's first tour, offered on its poster: five steps, about 90 s. */
export const Default: Story = {
  args: {
    poster: POSTER,
    title: 'Start here',
    task: 'Open the console, ask for a comparison, read the verdict, look closely at one change, work through the rest.',
    steps: 5,
    seconds: 90,
    readHref: '#start',
    onPlay: () => {},
  },
};
