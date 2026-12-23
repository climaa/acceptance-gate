import type { Meta, StoryObj } from '@storybook/react';

import { GapPills } from './GapPills';

const meta: Meta<typeof GapPills> = {
  title: 'Molecules/GapPills',
  component: GapPills,
};

export default meta;

type Story = StoryObj<typeof GapPills>;

export const Default: Story = {
  args: {
    gaps: [
      { dimension: 'code', label: 'code', count: 9 },
      { dimension: 'visual', label: 'visual', count: 12 },
      { dimension: 'acceptance', label: 'accept.', count: 2 },
      { dimension: 'health', label: 'health', count: 0 },
    ],
  },
};

/** Visual's column on its band: the dimension another chart or table is showing
 *  (census links the three on its home). */
export const Active: Story = {
  args: { ...Default.args, active: 'visual' },
};
