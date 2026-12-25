import type { Meta, StoryObj } from '@storybook/react';

import { Highlights } from './Highlights';

const meta: Meta<typeof Highlights> = {
  title: 'Molecules/Highlights',
  component: Highlights,
  args: {
    title: 'Summary',
    description: 'What changed and what to file first · measured 20 Nov 2026 at 0514dc9.',
    highlights: [
      {
        tone: 'alert',
        text: 'Visual is the widest gap: 14 of 19 console components have no story.',
        href: '#visual',
      },
      {
        tone: 'code',
        text: 'Most red coverage is unmeasured, not untested: 93.7% of files are reached by a test.',
        href: '#code',
      },
      {
        tone: 'acceptance',
        text: 'Acceptance rose 25 points in 30 days: 2 of 4 apps now have a scenario.',
        href: '#acceptance',
      },
      {
        tone: 'health',
        text: 'Health 84.7 B. Function size costs 10 of the 15.3 points it loses.',
        href: '#health',
      },
    ],
    onToggle: () => {},
  },
};

export default meta;

type Story = StoryObj<typeof Highlights>;

/** One line per finding and no description: census's Summary beside its title. */
export const Collapsed: Story = {
  args: { collapsed: true },
};

/** Opened by its chevron: the description, and every finding whole. */
export const Open: Story = {
  args: { collapsed: false },
};

/** No toggle: the card stays open and draws no chevron, as census shows its
 *  Summary below desktop width. */
export const Static: Story = {
  args: { collapsed: false, onToggle: undefined },
};
