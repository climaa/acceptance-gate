import type { Meta, StoryObj } from '@storybook/react';

import { Scrubber } from './Scrubber';

const meta: Meta<typeof Scrubber> = {
  title: 'Atoms/Scrubber',
  component: Scrubber,
};

export default meta;

type Story = StoryObj<typeof Scrubber>;

/**
 * 01-atoms: five segments, two full, the third part-filled. The tile's elapsed
 * rectangle is 106 px of a 246.4 px segment, so 0.43.
 */
export const Default: Story = {
  args: { steps: 5, current: 3, progress: 0.43 },
};
