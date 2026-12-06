import type { Meta, StoryObj } from '@storybook/react';

import { Stack } from '../Stack/Stack';
import { Text } from '../Text/Text';
import { Surface } from './Surface';

const meta: Meta<typeof Surface> = {
  title: 'Atoms/Surface',
  component: Surface,
};

export default meta;

type Story = StoryObj<typeof Surface>;

export const Default: Story = {
  render: () => (
    <Surface>
      <Stack gap={2}>
        <Text variant="label">Surface</Text>
        <Text variant="body-sm">A plain panel, a step apart from the page.</Text>
      </Stack>
    </Surface>
  ),
};

/** The page's own background and --space-5 inside: the panel a Card is drawn on. */
export const Base: Story = {
  render: () => (
    <Surface tone="base" padding={5}>
      <Stack gap={2}>
        <Text variant="label">Surface</Text>
        <Text variant="body-sm">On the page&apos;s own background, as a Card is.</Text>
      </Stack>
    </Surface>
  ),
};
