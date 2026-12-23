import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Player, type PlayerProps } from './Player';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document and the queries
// below match the previous test's DOM.
afterEach(cleanup);

const STILL = {
  light: 'report-light.jpg',
  dark: 'report-dark.jpg',
  width: 1280,
  height: 820,
  alt: 'A report comparing two screenshot sets.',
};

const PROPS: PlayerProps = {
  step: 3,
  steps: 5,
  title: 'Read the verdict',
  lede: 'A finished comparison opens on its counts — one per bucket.',
  still: STILL,
  callouts: [
    { label: 'The details of the run', box: { x: 18, y: 199, width: 350, height: 56 } },
    {
      label: 'Six things moved in this run',
      box: { x: 18, y: 581, width: 96, height: 38 },
    },
  ],
  current: 2,
  progress: 0.36,
  playing: true,
  elapsed: 41,
  total: 92,
  speed: 1,
  captions: true,
  sound: false,
  onExit: () => {},
  onPrevious: () => {},
  onPlayPause: () => {},
  onNext: () => {},
  onSpeed: () => {},
  onCaptions: () => {},
  onSound: () => {},
};

const renderPlayer = (props: Partial<PlayerProps> = {}) =>
  render(<Player {...PROPS} {...props} />);

/** The control names in the order Tab reaches them, as drawn. */
const TAB_ORDER = [
  'Exit playback',
  'Previous step',
  'Pause',
  'Next step',
  'Playback speed 1×',
  'Captions',
  'Sound',
];

/** A control's name: its label when it carries one, else its words. */
const nameOf = (element: HTMLElement) =>
  element.getAttribute('aria-label') ?? element.textContent;

describe('Player', () => {
  it('names its position in the tour and the step it is on', () => {
    // Arrange
    renderPlayer();

    // Act
    const heading = screen.getByRole('heading', { name: 'Read the verdict' });

    // Assert
    expect(heading.tagName).toBe('H2');
    expect(screen.getByText('Step 3 of 5')).toBeTruthy();
  });

  it('is a region named for playback', () => {
    // Arrange
    renderPlayer();

    // Act
    const region = screen.getByRole('region', { name: 'Tour playback' });

    // Assert
    expect(
      within(region).getByRole('heading', { name: 'Read the verdict' }),
    ).toBeTruthy();
  });

  it('reaches every control by Tab, in the order they are drawn', () => {
    // Arrange
    const { container } = renderPlayer();

    // Act
    // With no positive tabindex, Tab walks the focusable elements in document
    // order; jsdom has no Tab of its own, so the walk is read off the DOM.
    const focusable = [
      ...container.querySelectorAll<HTMLElement>('button, a[href], input, [tabindex]'),
    ];

    // Assert
    expect(focusable.map(nameOf)).toEqual(TAB_ORDER);
    for (const element of focusable) {
      expect(element.tabIndex).toBe(0);
      expect(element.hasAttribute('disabled')).toBe(false);
    }
  });

  it('never traps focus: Tab off the last control is left to the browser', () => {
    // Arrange
    renderPlayer();
    const sound = screen.getByRole('button', { name: 'Sound' });
    sound.focus();

    // Act
    const unhandled = fireEvent.keyDown(sound, { key: 'Tab' });

    // Assert
    expect(unhandled).toBe(true);
  });

  it('keeps "Exit playback" as the exit’s name even where it is drawn as "Exit"', () => {
    // Arrange
    renderPlayer();

    // Act
    const exit = screen.getByRole('button', { name: 'Exit playback' });

    // Assert
    expect(exit.textContent).toBe('Exit playback');
    expect(exit.querySelector('.ds-player__exit-more')?.textContent).toBe('playback');
  });

  it('offers Play in place of Pause when paused', () => {
    // Arrange
    renderPlayer({ playing: false });

    // Act
    const play = screen.queryByRole('button', { name: 'Play' });

    // Assert
    expect(play).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
  });

  it('shows the sound control, present and off', () => {
    // Arrange
    renderPlayer();

    // Act
    const sound = screen.getByRole('button', { name: 'Sound' });

    // Assert
    expect(sound.getAttribute('aria-pressed')).toBe('false');
  });

  it('draws no sound control for a tour with no voice, and ends Tab on captions', () => {
    // Arrange
    const { sound: _sound, onSound: _onSound, ...silent } = PROPS;

    // Act
    render(<Player {...silent} />);
    const focusable = [
      ...document.querySelectorAll<HTMLElement>('button, a[href], input, [tabindex]'),
    ];

    // Assert
    expect(screen.queryByRole('button', { name: 'Sound' })).toBeNull();
    expect(focusable.map(nameOf)).toEqual(TAB_ORDER.slice(0, -1));
  });

  it('marks captions on as a pressed toggle', () => {
    // Arrange
    renderPlayer();

    // Act
    const captions = screen.getByRole('button', { name: 'Captions' });

    // Assert
    expect(captions.getAttribute('aria-pressed')).toBe('true');
  });

  it('hides the caption, still mounted, when captions are off', () => {
    // Arrange
    const { container } = renderPlayer({ captions: false });

    // Act
    const caption = container.querySelector<HTMLElement>('.ds-player__caption');

    // Assert
    expect(caption?.querySelector('.ds-caption[aria-live="polite"]')).toBeTruthy();
    expect(caption?.hidden).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Captions' }).getAttribute('aria-pressed'),
    ).toBe('false');
  });

  it('captions the current callout over the step’s lede', () => {
    // Arrange
    const { container } = renderPlayer();

    // Act
    const caption = container.querySelector<HTMLElement>('.ds-player__caption');

    // Assert
    expect(caption?.hidden).toBe(false);
    expect(within(caption!).getByText('Six things moved in this run')).toBeTruthy();
    expect(within(caption!).getByText(PROPS.lede as string)).toBeTruthy();
  });

  it('shows elapsed over total time and the speed', () => {
    // Arrange
    renderPlayer({ elapsed: 41.8, total: 92, speed: 1.5 });

    // Act
    const time = screen.getByText('0:41 / 1:32');

    // Assert
    expect(time).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Playback speed 1.5×' }).textContent).toBe(
      '1.5×',
    );
  });

  it('places the tour on the scrubber, step by step', () => {
    // Arrange
    renderPlayer();

    // Act
    const bar = screen.getByRole('progressbar', { name: 'Tour progress' });

    // Assert
    expect(bar.getAttribute('aria-valuetext')).toBe('Step 3 of 5');
  });

  it('rings the current callout on the still', () => {
    // Arrange
    const { container } = renderPlayer();

    // Act
    const current = container.querySelectorAll(
      '.ds-player__still--wide .ds-callout-marker--current',
    );

    // Assert
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent).toBe('2');
  });

  it('cuts a phone’s still round the current callout when given a window', () => {
    // Arrange
    const { container } = renderPlayer({ crop: { width: 340, height: 218 } });

    // Act
    const phone = container.querySelector<HTMLElement>(
      '.ds-player__still--phone .ds-still-figure__still',
    );

    // Assert
    // Callout 2's box centred in a 425 × 272.5 window at 0.8, left edge clamped.
    expect(phone?.style.left).toBe('0px');
    expect(phone?.style.top).toBe(`${-(600 - 272.5 / 2) * 0.8}px`);
  });

  it.each([
    ['Exit playback', 'onExit'],
    ['Previous step', 'onPrevious'],
    ['Pause', 'onPlayPause'],
    ['Next step', 'onNext'],
    ['Playback speed 1×', 'onSpeed'],
    ['Captions', 'onCaptions'],
    ['Sound', 'onSound'],
  ] as const)(
    'calls back when %s is pressed, and holds no state of its own',
    (name, prop) => {
      // Arrange
      const callback = vi.fn();
      renderPlayer({ [prop]: callback });

      // Act
      fireEvent.click(screen.getByRole('button', { name }));

      // Assert
      expect(callback).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name })).toBeTruthy();
    },
  );
});
