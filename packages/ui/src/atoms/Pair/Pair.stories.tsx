import type { Meta, StoryObj } from '@storybook/react';

import { Stack } from '../Stack/Stack';
import { Surface } from '../Surface/Surface';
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

/** Start holds two lines and End four: from 1280 px Start stretches to End's height. */
export const Default: Story = {
  render: () => (
    <Pair>
      <Pair.Start>
        <Surface>
          <Stack gap={2}>
            <Text variant="label">Start</Text>
            <Text variant="body-sm">Line 1</Text>
            <Text variant="body-sm">Line 2</Text>
          </Stack>
        </Surface>
      </Pair.Start>
      <Pair.End>
        <Surface>
          <Stack gap={2}>
            <Text variant="label">End</Text>
            <Text variant="body-sm">Line 1</Text>
            <Text variant="body-sm">Line 2</Text>
            <Text variant="body-sm">Line 3</Text>
            <Text variant="body-sm">Line 4</Text>
          </Stack>
        </Surface>
      </Pair.End>
    </Pair>
  ),
};

/**
 * The pair inside a parent with a gap, beside a sibling. Below 1280 px the pair adds
 * no box of its own, so the parent's gap spaces Start, End and the sibling alike;
 * from 1280 px the row is one item of the parent, the same gap away from the next.
 */
export const InAStack: Story = {
  render: () => (
    <Stack gap={6}>
      <Pair>
        <Pair.Start>
          <Surface>
            <Stack gap={2}>
              <Text variant="label">Start</Text>
              <Text variant="body-sm">Line 1</Text>
              <Text variant="body-sm">Line 2</Text>
            </Stack>
          </Surface>
        </Pair.Start>
        <Pair.End>
          <Surface>
            <Stack gap={2}>
              <Text variant="label">End</Text>
              <Text variant="body-sm">Line 1</Text>
              <Text variant="body-sm">Line 2</Text>
              <Text variant="body-sm">Line 3</Text>
              <Text variant="body-sm">Line 4</Text>
            </Stack>
          </Surface>
        </Pair.End>
      </Pair>
      <Surface>
        <Stack gap={2}>
          <Text variant="label">After the pair</Text>
          <Text variant="body-sm">Line 1</Text>
        </Stack>
      </Surface>
    </Stack>
  ),
};
