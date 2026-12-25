import type { Meta, StoryObj } from '@storybook/react';

import { Pie } from './Pie';

const meta: Meta<typeof Pie> = {
  title: 'Molecules/Pie',
  component: Pie,
};

export default meta;

type Story = StoryObj<typeof Pie>;

export const Default: Story = {
  args: {
    slices: [
      { key: 'exports', value: 63, tone: 'chart' },
      { key: 'files', value: 56, tone: 'chart-2' },
      { key: 'dependencies', value: 12, tone: 'chart-4' },
      { key: 'types', value: 8, tone: 'chart-3' },
      { key: 'cycles', value: 6, tone: 'rest' },
    ],
  },
};

/** Nothing to count: one solid circle in the grey of an empty part. */
export const Empty: Story = {
  args: { slices: [{ key: 'exports', value: 0, tone: 'chart' }] },
};

/** Small, among other figures: parts that are something to fix, a seam between them. */
export const Small: Story = {
  args: {
    size: 'sm',
    slices: [
      { key: 'own', value: 4, tone: 'chart-2' },
      { key: 'inherited', value: 24, tone: 'warning' },
      { key: 'none', value: 3, tone: 'danger' },
    ],
  },
};
