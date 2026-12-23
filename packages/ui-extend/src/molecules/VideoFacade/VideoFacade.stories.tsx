import type { Meta, StoryObj } from '@storybook/react';

import poster from './fixtures/manual-tour-video-poster.jpg';
import { VideoFacade } from './VideoFacade';

const meta: Meta<typeof VideoFacade> = {
  title: 'Molecules/VideoFacade',
  component: VideoFacade,
};

export default meta;

type Story = StoryObj<typeof VideoFacade>;

/**
 * The console tour's narrated export, offered by its first second. The poster is
 * a copy from `designs/assets/`, where 02-molecules fills the tile from, so a
 * new export never moves this baseline. Only the poster is captured: the player
 * a press swaps in is the video host's, which a capture neither reaches nor
 * should, and no tile draws it.
 */
export const Default: Story = {
  args: {
    href: 'https://youtu.be/SB3ZhJDeoLw',
    embedSrc:
      'https://www.youtube-nocookie.com/embed/SB3ZhJDeoLw?autoplay=1&cc_load_policy=1&rel=0',
    title: 'The console tour, narrated (0:28)',
    label: 'Watch it narrated on YouTube (0:28)',
    caption: 'Narrated · 0:28 · on YouTube',
    poster: { src: poster.src, width: 1280, height: 720 },
  },
};
