import type { Meta, StoryObj } from '@storybook/react';

import { RoleChoiceCard } from './RoleChoiceCard';

/** lucide `calendar-days`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev */
function CalendarDaysGlyph() {
  return (
    <svg
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      viewBox="0 0 24 24"
    >
      <path d="M8 2v4" />
      <path d="M16 2v4" />
      <rect height="18" rx="2" width="18" x="3" y="4" />
      <path d="M3 10h18" />
      <path d="M8 14h.01" />
      <path d="M12 14h.01" />
      <path d="M16 14h.01" />
      <path d="M8 18h.01" />
      <path d="M12 18h.01" />
      <path d="M16 18h.01" />
    </svg>
  );
}

const meta: Meta<typeof RoleChoiceCard> = {
  title: 'Molecules/RoleChoiceCard',
  component: RoleChoiceCard,
};

export default meta;

type Story = StoryObj<typeof RoleChoiceCard>;

/** A planner's answer and its two tours, as the tile draws it. The words are sample text (§7.6). */
export const Default: Story = {
  args: {
    answer: 'I plan the week',
    role: 'Planner',
    product: 'Buildings',
    icon: <CalendarDaysGlyph />,
    tours: [
      { title: 'Plan your first week', href: '#plan' },
      { title: 'Publish the week and read the answers', href: '#publish' },
    ],
  },
};
