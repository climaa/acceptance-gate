import type { Meta, StoryObj } from '@storybook/react';

import reportDark from './fixtures/manual-report-dark.jpg';
import reportLight from './fixtures/manual-report-light.jpg';
import { Player } from './Player';

/**
 * The fixture still, copied from `designs/assets/` where 03-organisms fills its
 * tiles from: a report once per theme at 1280 × 820. A copy rather than the
 * manual's own capture, so a fresh capture of the console never moves these
 * baselines.
 */
const REPORT = {
  light: reportLight.src,
  dark: reportDark.src,
  width: 1280,
  height: 820,
  alt: 'A report comparing two screenshot sets: the details of the run, then a chip per bucket, six changed and a hundred unchanged of 106.',
};

const meta: Meta<typeof Player> = {
  title: 'Organisms/Player',
  component: Player,
  args: {
    step: 3,
    steps: 5,
    title: 'Read the verdict',
    lede: 'A finished comparison opens on its counts — one per bucket.',
    still: REPORT,
    // The report still's callouts, as StillFigure's CurrentCallout places them.
    callouts: [
      { label: 'The details of the run', box: { x: 18, y: 199, width: 350, height: 56 } },
      {
        label: 'Six things moved in this run',
        box: { x: 18, y: 581, width: 96, height: 38 },
      },
    ],
    current: 2,
    // The tile's 60 px of the third segment.
    progress: 0.36,
    playing: true,
    elapsed: 41,
    total: 92,
    speed: 1,
    captions: true,
    onExit: () => {},
    onPrevious: () => {},
    onPlayPause: () => {},
    onNext: () => {},
    onSpeed: () => {},
    onCaptions: () => {},
    // The phone's window: 358 px of column less the panel's hairlines and the
    // stage's 8 px each side, by the tile's 218 px.
    crop: { width: 340, height: 218 },
  },
};

export default meta;

type Story = StoryObj<typeof Player>;

/** The console tour playing step 3 of 5, its second callout current, with the
 *  sound control a tour with a voice offers, off. */
export const Default: Story = {
  args: { sound: false, onSound: () => {} },
};

/** The same tour with no voice: no sound control is drawn, so none changes
 *  nothing. The manual plays its tours this way while they have no voice (O6). */
export const Silent: Story = {};
