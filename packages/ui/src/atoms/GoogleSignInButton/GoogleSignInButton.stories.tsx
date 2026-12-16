import type { Meta, StoryObj } from '@storybook/react';

import { GoogleSignInButton } from './GoogleSignInButton';

const meta: Meta<typeof GoogleSignInButton> = {
  title: 'Atoms/GoogleSignInButton',
  component: GoogleSignInButton,
};

export default meta;

type Story = StoryObj<typeof GoogleSignInButton>;

export const Default: Story = {};

/** The redirect has started: busy, no longer pressable, and never dimmed. */
export const Loading: Story = {
  args: { loading: true },
};
