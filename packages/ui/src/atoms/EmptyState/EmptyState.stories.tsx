import type { Meta, StoryObj } from '@storybook/react';

import { Button } from '../Button/Button';
import { EmptyState } from './EmptyState';

const meta: Meta<typeof EmptyState> = {
  title: 'Atoms/EmptyState',
  component: EmptyState,
};

export default meta;

type Story = StoryObj<typeof EmptyState>;

export const MessageOnly: Story = {
  args: { message: 'No posts for this tag.' },
};

// The board's icon, Lucide's `triangle`: an outline with round joins, stroked in
// currentColor so it takes `.ds-empty__icon`'s colour in either theme.
const icon = (
  <svg
    viewBox="0 0 24 24"
    width="32"
    height="32"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M13.73 4a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
  </svg>
);

export const WithIcon: Story = {
  args: { message: 'No posts for this tag.', icon },
};

export const WithIconAndAction: Story = {
  args: {
    message: 'No posts for this tag.',
    icon,
    action: <Button variant="secondary">Clear filter</Button>,
  },
};

/** A list with nothing in it yet: a title over the message, which says what to do. */
export const WithTitle: Story = {
  args: {
    title: 'No posts yet.',
    message: 'Write one and publish it.',
    icon,
    action: <Button>New post</Button>,
  },
};
