// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CoverTourCard } from '@/components/CoverTourCard';

/**
 * The cover's Play is a press, not a link: it navigates to the tour's page
 * through the app's router, and playback starts there by in-app state. jsdom,
 * because a press needs a document to click in.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  push.mockClear();
});

describe('the tour card on the cover', () => {
  it("plays by navigating to the tour's page, with no parameter", () => {
    // Arrange
    act(() =>
      root.render(
        createElement(CoverTourCard, {
          poster: {
            light: '/l.jpg',
            dark: '/d.jpg',
            width: 4,
            height: 3,
            alt: 'A poster.',
          },
          title: 'A tour',
          task: 'Do one thing.',
          steps: 3,
          seconds: 40,
          href: '/start',
        }),
      ),
    );
    const play = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Play the tour',
    );

    // Act
    act(() => play?.click());

    // Assert
    expect(push).toHaveBeenCalledExactlyOnceWith('/start');
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/start');
  });
});
