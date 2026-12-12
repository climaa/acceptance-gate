import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TourCard, type TourCardProps } from './TourCard';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document and the queries
// below match the previous test's DOM.
afterEach(cleanup);

// Stands in for `next/link`, which packages/ui may not depend on (see Link.tsx).
function RouterLink(props: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a data-router="" {...props} />;
}

const POSTER = {
  light: 'console-light.jpg',
  dark: 'console-dark.jpg',
  width: 1280,
  height: 820,
  alt: 'The visual-diff console: three screenshot sets and two reports.',
};

const PROPS: TourCardProps = {
  poster: POSTER,
  title: 'Start here',
  task: 'Open the console, ask for a comparison, read the verdict.',
  steps: 5,
  seconds: 90,
  readHref: '/start',
  onPlay: () => {},
};

describe('TourCard', () => {
  it('names the tour in a heading, with its task under it', () => {
    // Arrange
    render(<TourCard {...PROPS} />);

    // Act
    const heading = screen.getByRole('heading', { level: 2, name: 'Start here' });

    // Assert
    expect(heading).toBeTruthy();
    expect(screen.getByText(PROPS.task).tagName).toBe('P');
  });

  it('says how many steps the tour has and how long it plays', () => {
    // Arrange
    render(<TourCard {...PROPS} />);

    // Act
    const kicker = screen.getByText(/^Tour ·/);

    // Assert
    expect(kicker.textContent).toBe('Tour · 5 steps · about 90 s');
  });

  it('counts a tour of one step in the singular', () => {
    // Arrange
    render(<TourCard {...PROPS} steps={1} seconds={20} />);

    // Act
    const kicker = screen.getByText(/^Tour ·/);

    // Assert
    expect(kicker.textContent).toBe('Tour · 1 step · about 20 s');
  });

  it('describes the poster by its alt, in either theme', () => {
    // Arrange
    render(<TourCard {...PROPS} />);

    // Act
    const posters = screen.getAllByRole('img', { name: POSTER.alt });

    // Assert
    expect(posters.map((img) => img.getAttribute('src'))).toEqual([
      POSTER.light,
      POSTER.dark,
    ]);
  });

  it('plays the tour from a button named "Play the tour"', () => {
    // Arrange
    const onPlay = vi.fn();
    render(<TourCard {...PROPS} onPlay={onPlay} />);

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'Play the tour' }));

    // Assert
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('reads the tour from a link named "Read it" to the tour\'s page', () => {
    // Arrange
    render(<TourCard {...PROPS} />);

    // Act
    const link = screen.getByRole('link', { name: 'Read it' });

    // Assert
    expect(link.getAttribute('href')).toBe('/start');
  });

  it('renders the read link through the element the caller names', () => {
    // Arrange
    render(<TourCard {...PROPS} as={RouterLink} />);

    // Act
    const link = screen.getByRole('link', { name: 'Read it' });

    // Assert
    expect(link.hasAttribute('data-router')).toBe(true);
  });

  it('takes the heading level the page needs', () => {
    // Arrange
    render(<TourCard {...PROPS} headingLevel="h3" />);

    // Act
    const heading = screen.getByRole('heading', { name: 'Start here' });

    // Assert
    expect(heading.tagName).toBe('H3');
  });

  it('appends a caller-supplied className to the card', () => {
    // Arrange
    const { container } = render(<TourCard {...PROPS} className="u-mt-2" />);

    // Act
    const card = container.firstElementChild;

    // Assert
    expect(card?.className).toBe(
      'ds-surface ds-surface--base ds-surface--pad-5 ds-card ds-tour-card u-mt-2',
    );
  });
});
