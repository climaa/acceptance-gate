import type { Decorator, Meta, StoryObj } from '@storybook/react';

import { CalloutMarker } from './CalloutMarker';

/**
 * The marker's ring is drawn outside its 28 px box, so a frame flush to the box
 * would cut it. 01-atoms keeps 3 px round the box — the current ring's width —
 * and this frame is that room, not a value of the component: wherever the
 * marker sits over a still, the still is its room.
 */
const withRingRoom: Decorator = (Story) => (
  <div style={{ display: 'flex', padding: '3px' }}>
    <Story />
  </div>
);

const meta: Meta<typeof CalloutMarker> = {
  title: 'Atoms/CalloutMarker',
  component: CalloutMarker,
  decorators: [withRingRoom],
};

export default meta;

type Story = StoryObj<typeof CalloutMarker>;

export const Rest: Story = {
  args: { number: 2 },
};

export const Current: Story = {
  args: { number: 2, current: true },
};
