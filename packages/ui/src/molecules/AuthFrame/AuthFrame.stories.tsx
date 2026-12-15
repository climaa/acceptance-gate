import type { Meta, StoryObj } from '@storybook/react';

import { Button } from '../../atoms/Button/Button';
import { AuthFrame } from './AuthFrame';

const meta: Meta<typeof AuthFrame> = {
  title: 'Molecules/AuthFrame',
  component: AuthFrame,
  args: {
    kicker: 'Example Ledger',
    title: 'Sign in to Example Ledger',
    lede: 'The shared notebook your assistant reads and writes for you.',
    actions: <Button>Sign in</Button>,
    note: 'Only invited accounts can enter.',
  },
};

export default meta;

type Story = StoryObj<typeof AuthFrame>;

/** The last attempt failed: announced at once. */
export const Danger: Story = {
  args: {
    notice: {
      tone: 'danger',
      title: 'Example Ledger could not reach the provider.',
      body: 'Try again in a moment. Nothing was changed.',
    },
  },
};

/** Something to know before signing in again: announced politely. */
export const Info: Story = {
  args: {
    notice: {
      tone: 'info',
      title: 'Your session ended.',
      body: 'Sign in again to pick up where you left off.',
    },
  },
};

/** A first visit: nothing has happened yet. */
export const None: Story = {};
