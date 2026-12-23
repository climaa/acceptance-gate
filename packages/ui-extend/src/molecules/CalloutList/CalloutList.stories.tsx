import type { Meta, StoryObj } from '@storybook/react';

import { CalloutList } from './CalloutList';

const meta: Meta<typeof CalloutList> = {
  title: 'Molecules/CalloutList',
  component: CalloutList,
};

export default meta;

type Story = StoryObj<typeof CalloutList>;

/** The console still's three callouts at rest, as StillFigure's Default
 *  places them: the sets' first row, their sha column and their story counts. */
export const Default: Story = {
  args: {
    callouts: [
      'One row per screenshot set',
      'The commit and branch behind each set',
      'How many stories it holds',
    ],
  },
};
