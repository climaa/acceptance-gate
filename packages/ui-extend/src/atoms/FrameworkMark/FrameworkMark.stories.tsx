import type { Meta, StoryObj } from '@storybook/react';

import { FrameworkMark } from './FrameworkMark';

const meta: Meta<typeof FrameworkMark> = {
  title: 'Atoms/FrameworkMark',
  component: FrameworkMark,
};

export default meta;

type Story = StoryObj<typeof FrameworkMark>;

/** The three marks, in the order census's cards name them: Expo, Next.js, React. */
export const Marks: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: 'var(--space-6)' }}>
      <FrameworkMark framework="expo" />
      <FrameworkMark framework="next" />
      <FrameworkMark framework="react" />
    </div>
  ),
};
