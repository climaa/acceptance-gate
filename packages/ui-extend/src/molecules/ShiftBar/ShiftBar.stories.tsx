import type { Meta, StoryObj } from '@storybook/react';

import { ShiftBar } from './ShiftBar';

const meta: Meta<typeof ShiftBar> = {
  title: 'Molecules/ShiftBar',
  component: ShiftBar,
  args: { lines: [0.1, 0.25] },
};

export default meta;

type Story = StoryObj<typeof ShiftBar>;

export const Good: Story = { args: { value: 0.079, band: 'good' } };

export const NeedsWork: Story = { args: { value: 0.173, band: 'needs-work' } };

export const Poor: Story = { args: { value: 0.312, band: 'poor' } };

/** Past the axis's end the bar is full and cut. A phone's bar names its lines. */
export const PastScale: Story = {
  args: { value: 0.462, band: 'poor' },
  tags: ['visual-diff:all-viewports'],
};

/** An address the newest code no longer has: outlined, whatever its value. */
export const Removed: Story = { args: { value: 0.172, band: 'removed' } };

/** Nothing moved: no bar. */
export const Zero: Story = { args: { value: 0, band: 'good' } };

/** Another scale: a paint in milliseconds, its lines named in seconds at every width. */
export const Seconds: Story = {
  args: {
    value: 4800,
    band: 'poor',
    lines: [2500, 4000],
    end: 6000,
    tick: (line) => `${line / 1000} s`,
    ticks: 'always',
  },
};
