import type { Meta, StoryObj } from '@storybook/react';

import consoleDark from './fixtures/manual-console-dark.jpg';
import consoleLight from './fixtures/manual-console-light.jpg';
import reportDark from './fixtures/manual-report-dark.jpg';
import reportLight from './fixtures/manual-report-light.jpg';
import { StillFigure } from './StillFigure';

/**
 * Fixture stills, copied from `designs/assets/` where 02-molecules fills its
 * tiles from: a still of the console's home and one of a report, each once per
 * theme at 1280 × 820. Copies rather than the manual's own captures, so a fresh
 * capture of the console never moves these baselines.
 */
const CONSOLE = {
  light: consoleLight.src,
  dark: consoleDark.src,
  width: 1280,
  height: 820,
  alt: 'The visual-diff console: three screenshot sets with their sha, branch, date and story count, a form to start a job, and two reports.',
};

const REPORT = {
  light: reportLight.src,
  dark: reportDark.src,
  width: 1280,
  height: 820,
  alt: 'A report comparing two screenshot sets: the details of the run, then a chip per bucket, six changed and a hundred unchanged of 106.',
};

const meta: Meta<typeof StillFigure> = {
  title: 'Molecules/StillFigure',
  component: StillFigure,
};

export default meta;

type Story = StoryObj<typeof StillFigure>;

/** The console still, three callouts at rest: the sets' first row, their sha
 *  column and their story counts. */
export const Default: Story = {
  args: {
    still: CONSOLE,
    callouts: [
      { x: 35, y: 236, width: 572, height: 66 },
      { x: 129, y: 194, width: 70, height: 230 },
      { x: 363, y: 194, width: 60, height: 230 },
    ],
  },
};

/** The report still, callout 2 current: a ring on its marker and an outline
 *  round the `changed` chip it names, and nothing else. */
export const CurrentCallout: Story = {
  args: {
    still: REPORT,
    callouts: [
      { x: 18, y: 199, width: 350, height: 56 },
      { x: 18, y: 581, width: 96, height: 38 },
    ],
    current: 2,
  },
};
