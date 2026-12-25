import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { VideoFacade, type VideoFacadeProps } from './VideoFacade';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document.
afterEach(cleanup);

const PROPS: VideoFacadeProps = {
  href: 'https://youtu.be/SB3ZhJDeoLw',
  embedSrc: 'https://www.youtube-nocookie.com/embed/SB3ZhJDeoLw?autoplay=1',
  title: 'The console tour, narrated (0:28)',
  label: 'Watch it narrated on YouTube (0:28)',
  caption: 'Narrated · 0:28 · on YouTube',
  poster: { src: 'poster.jpg', width: 1280, height: 720 },
};

describe('VideoFacade', () => {
  it('offers the video as a link to it, with no player until a press', () => {
    // Arrange
    const { container } = render(<VideoFacade {...PROPS} />);

    // Act
    const link = screen.getByRole('link', { name: PROPS.label });

    // Assert
    expect(link.getAttribute('href')).toBe(PROPS.href);
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('img')?.getAttribute('alt')).toBe('');
    expect(screen.getByText(PROPS.caption!).tagName).toBe('FIGCAPTION');
  });

  it('swaps the player in on a press and moves focus into it', () => {
    // Arrange
    render(<VideoFacade {...PROPS} />);
    const link = screen.getByRole('link', { name: PROPS.label });

    // Act
    const followed = fireEvent.click(link);

    // Assert
    const player = screen.getByTitle(PROPS.title);
    expect(followed).toBe(false);
    expect(player.tagName).toBe('IFRAME');
    expect(player.getAttribute('src')).toBe(PROPS.embedSrc);
    expect(document.activeElement).toBe(player);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it.each([
    ['meta', { metaKey: true }],
    ['ctrl', { ctrlKey: true }],
    ['shift', { shiftKey: true }],
    ['middle button', { button: 1 }],
  ])('leaves a %s press to the browser', (_, modifier) => {
    // Arrange
    const { container } = render(<VideoFacade {...PROPS} />);
    const link = screen.getByRole('link', { name: PROPS.label });

    // Act
    const followed = fireEvent.click(link, modifier);

    // Assert
    expect(followed).toBe(true);
    expect(container.querySelector('iframe')).toBeNull();
  });

  it('draws no caption when none is given', () => {
    // Arrange
    const { caption: _, ...rest } = PROPS;

    // Act
    const { container } = render(<VideoFacade {...rest} />);

    // Assert
    expect(container.querySelector('figcaption')).toBeNull();
  });
});
