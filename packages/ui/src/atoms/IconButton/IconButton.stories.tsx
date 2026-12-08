import type { Meta, StoryObj } from '@storybook/react';

import { IconButton } from './IconButton';
import { OutGlyph } from './OutGlyph';

/**
 * The glyph 01-atoms draws in this tile — lucide's `wand-sparkles`, stroked, the
 * way `Dialog`'s close is stroked. It is a sample rather than part of the atom:
 * `IconButton` takes whatever glyph it is handed, and the one the visual-diff
 * console hands it lives with the panel that has a reason to.
 *
 * An `Icon` atom was considered for 01-atoms and declined (#339); the twin in
 * `RunPanel.tsx` stays where it is for that reason, not for want of a decision.
 */
const Wand = () => (
  // The twin of this block is `WandGlyph` in the visual-diff console's
  // `RunPanel.tsx`; the comment above says why the two stay apart. Line-scoped
  // rather than `fallow-ignore-file`, so a real clone in this file still reports.
  // fallow-ignore-next-line code-duplication -- deliberate split from the console's WandGlyph, see docblock above; asserted equal by apps/visual-diff-ui's wand-glyph test
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72" />
    <path d="m14 7 3 3" />
    <path d="M5 6v4" />
    <path d="M19 14v4" />
    <path d="M10 2v2" />
    <path d="M7 8H3" />
    <path d="M21 16h-4" />
    <path d="M11 3H9" />
  </svg>
);

const meta: Meta<typeof IconButton> = {
  title: 'Atoms/IconButton',
  component: IconButton,
  args: { label: 'suggest a label', children: <Wand /> },
};

export default meta;

type Story = StoryObj<typeof IconButton>;

/**
 * Every cell of the variant × size grid gets a story, which is NOT what
 * `Button.stories.tsx` beside it does — that file states the other convention
 * outright, keeping one story per variant at the default size and adding the
 * sizes once. Three variants and two sizes is a small enough grid to draw whole,
 * and every cell is a captured baseline; if that trade stops being worth it,
 * collapsing to Button's shape is the change to make.
 */
export const Secondary: Story = {
  args: { variant: 'secondary' },
};

export const SecondarySmall: Story = {
  args: { variant: 'secondary', size: 'sm' },
};

export const Ghost: Story = {
  args: { variant: 'ghost' },
};

export const GhostSmall: Story = {
  args: { variant: 'ghost', size: 'sm' },
};

/**
 * A link rather than a button: the glyph that leaves for a new tab, as census's
 * Tiles section puts it beside each `shot` link. The `href` is a fragment so a
 * click in Storybook goes nowhere.
 */
export const GhostSmallNewTab: Story = {
  args: {
    as: 'a',
    href: '#',
    target: '_blank',
    rel: 'noopener noreferrer',
    variant: 'ghost',
    size: 'sm',
    label: 'shot, new tab',
    children: <OutGlyph />,
  },
};

/**
 * 01-atoms draws the danger row with lucide's `trash-2`, the glyph it is for:
 * a wand on a red ground would be a sample nobody will ever see.
 */
const Trash = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M10 11v6" />
    <path d="M14 11v6" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
    <path d="M3 6h18" />
    <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </svg>
);

export const Danger: Story = {
  args: { variant: 'danger', label: 'delete report', children: <Trash /> },
};

export const DangerSmall: Story = {
  args: { variant: 'danger', size: 'sm', label: 'delete report', children: <Trash /> },
};

export const Disabled: Story = {
  args: { variant: 'secondary', disabled: true },
};
