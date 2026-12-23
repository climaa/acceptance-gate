import type { Meta, StoryObj } from '@storybook/react';

import { Transcript } from './Transcript';

const meta: Meta<typeof Transcript> = {
  title: 'Molecules/Transcript',
  component: Transcript,
};

export default meta;

type Story = StoryObj<typeof Transcript>;

/** The console tour's five steps with the third current, as the tile draws it. */
export const Default: Story = {
  args: {
    current: 3,
    steps: [
      {
        title: 'Open the console',
        lede: 'It opens on what has been photographed so far: a row per screenshot set.',
      },
      {
        title: 'Ask for a comparison',
        lede: 'Pick a before and an after, and the job form fills itself from the choice.',
      },
      {
        title: 'Read the verdict',
        lede: 'A finished comparison opens on its counts — one per bucket, with both sets named above them.',
      },
      {
        title: 'Look closely at one change',
        lede: 'The comparison opens over the report: before, after, and the diff the run generated.',
      },
      {
        title: 'Work through the rest',
        lede: 'Marking a variant reviewed advances a count.',
      },
    ],
  },
};
