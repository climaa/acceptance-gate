import type { Meta, StoryObj } from '@storybook/react';

import { Caption } from './Caption';

const meta: Meta<typeof Caption> = {
  title: 'Molecules/Caption',
  component: Caption,
};

export default meta;

type Story = StoryObj<typeof Caption>;

/** The report still's tour step with callout 2 current, as the tile draws it. */
export const Default: Story = {
  args: {
    number: 2,
    label: 'Six things moved in this run',
    lede: 'A finished comparison opens on its counts — one per bucket.',
  },
};
