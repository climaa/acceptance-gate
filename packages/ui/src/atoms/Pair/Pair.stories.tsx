import type { Meta, StoryObj } from '@storybook/react';
import type { CSSProperties } from 'react';

import { Stack } from '../Stack/Stack';
import { Text } from '../Text/Text';
import { Pair } from './Pair';

const meta: Meta<typeof Pair> = {
  title: 'Atoms/Pair',
  component: Pair,
  // The layout is the whole component: side by side at desktop, stacked on a
  // phone. Only both viewports photograph that claim.
  tags: ['visual-diff:all-viewports'],
};

export default meta;

type Story = StoryObj<typeof Pair>;

// A plain plate stands in for whatever the pair holds, so the atom's story draws
// nothing from a tier above it.
const plate: CSSProperties = {
  padding: 'var(--space-6)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-lg)',
  background: 'var(--color-bg-subtle)',
};

function Plate({ title, lines }: { title: string; lines: number }) {
  return (
    <div style={plate}>
      <Stack gap={2}>
        <Text variant="label">{title}</Text>
        {Array.from({ length: lines }, (_, i) => (
          <Text key={i} variant="body-sm">
            Line {i + 1}
          </Text>
        ))}
      </Stack>
    </div>
  );
}

/**
 * Start holds two lines and End four: from 1280 px Start stretches to End's
 * height. The plate after the pair shows the parent's gap spacing all three.
 */
export const Default: Story = {
  render: () => (
    <Stack gap={6}>
      <Pair>
        <Pair.Start>
          <Plate title="Start" lines={2} />
        </Pair.Start>
        <Pair.End>
          <Plate title="End" lines={4} />
        </Pair.End>
      </Pair>
      <Plate title="After the pair" lines={1} />
    </Stack>
  ),
};
