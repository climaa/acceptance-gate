// @vitest-environment jsdom
import axe from 'axe-core';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CoverTourCard } from '@/components/CoverTourCard';
import { StartScreen } from '@/components/StartScreen';
import { TOUR } from '@/content/tour';
import { startProps } from '@/lib/start';

/**
 * `/start` plays the tour on a press, and the address carries the step
 * (§7.5): never on load, `?step=n` opens paused at `n`, Play and playback
 * replace the address with the step, Exit takes it away, and the cover's Play
 * starts playback with no parameter. jsdom, because a press and an address
 * need a document.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const PROPS = startProps();

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'],
  });
  history.replaceState(null, '', '/start');
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.documentElement.removeAttribute('data-theme');
  push.mockClear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Renders `/start` as the page does, then lets its after-paint read run. */
function renderStart() {
  act(() => root.render(createElement(StartScreen, PROPS)));
  act(() => vi.advanceTimersByTime(0));
}

/** Plays `ms` of the reader's time. */
const play = (ms: number) => act(() => vi.advanceTimersByTime(ms));

const button = (name: string) =>
  [...container.querySelectorAll('button')].find(
    (one) => (one.getAttribute('aria-label') ?? one.textContent) === name,
  );

const press = (name: string) => act(() => button(name)!.click());

const player = () => container.querySelector('[aria-label="Tour playback"]');

const position = () => container.querySelector('.ds-player__position')?.textContent;

describe('/start, before any press', () => {
  it('never plays on load: the tour is read, Play offered, the address untouched', () => {
    // Arrange
    const replace = vi.spyOn(history, 'replaceState');

    // Act
    renderStart();
    play(10_000);

    // Assert
    expect(player()).toBeNull();
    expect(button('Play the tour')?.disabled).toBe(false);
    expect(container.querySelectorAll('.ds-tour-step')).toHaveLength(TOUR.length);
    expect(replace).not.toHaveBeenCalled();
    expect(location.search).toBe('');
  });

  it('opens paused at step 3 from ?step=3, and stays there', () => {
    // Arrange
    history.replaceState(null, '', '/start?step=3');

    // Act
    renderStart();
    play(10_000);

    // Assert
    expect(player()).not.toBeNull();
    expect(position()).toBe('Step 3 of 5');
    expect(button('Play')).toBeDefined();
    expect(button('Pause')).toBeUndefined();
    expect(location.search).toBe('?step=3');
  });

  it('refuses a step out of the tour to step 1, paused', () => {
    // Arrange
    history.replaceState(null, '', '/start?step=9');

    // Act
    renderStart();

    // Assert
    expect(position()).toBe('Step 1 of 5');
    expect(button('Play')).toBeDefined();
    expect(location.search).toBe('?step=1');
  });
});

describe('/start, played', () => {
  it('writes the step with history.replaceState on Play, focus on pause', () => {
    // Arrange
    renderStart();
    const replace = vi.spyOn(history, 'replaceState');

    // Act
    press('Play the tour');

    // Assert
    expect(position()).toBe('Step 1 of 5');
    expect(replace).toHaveBeenCalledWith(history.state, '', '/start?step=1');
    expect(location.search).toBe('?step=1');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Pause');
    expect(history.length).toBe(1);
  });

  it('replaces the address with the step as playback advances', () => {
    // Arrange
    renderStart();
    press('Play the tour');
    const first = PROPS.holds[0]!.reduce((a, b) => a + b, 0);

    // Act
    play(Math.ceil(first * 1000) + 200);

    // Assert
    expect(position()).toBe('Step 2 of 5');
    expect(location.search).toBe('?step=2');
    expect(
      container.querySelector('.ds-transcript [aria-current="step"]')?.textContent,
    ).toContain(TOUR[1]!.title);
  });

  it('holds still while focus is on a control other than play/pause', () => {
    // Arrange
    renderStart();
    press('Play the tour');

    // Act
    act(() => button('Next step')!.focus());
    play(60_000);

    // Assert
    expect(position()).toBe('Step 1 of 5');
    expect(button('Pause')).toBeDefined();
  });

  it('takes the parameter away on Exit, and gives focus back to Play', () => {
    // Arrange
    renderStart();
    press('Play the tour');
    const replace = vi.spyOn(history, 'replaceState');

    // Act
    press('Exit playback');

    // Assert
    expect(player()).toBeNull();
    expect(location.search).toBe('');
    expect(replace).toHaveBeenLastCalledWith(history.state, '', '/start');
    expect(document.activeElement?.textContent).toBe('Play the tour');
  });

  it('starts playing from the cover’s Play, with no parameter in the address it asks for', () => {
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
          steps: 5,
          seconds: 93,
          href: '/start',
        }),
      ),
    );

    // Act
    press('Play the tour');
    renderStart();

    // Assert
    expect(push).toHaveBeenCalledExactlyOnceWith('/start');
    expect(player()).not.toBeNull();
    expect(button('Pause')).toBeDefined();
  });

  it.each(['light', 'dark'])(
    'has no axe violations while playing, %s theme',
    async (theme) => {
      // Arrange
      document.documentElement.setAttribute('data-theme', theme);
      renderStart();
      press('Play the tour');
      vi.useRealTimers();

      // Act
      const results = await axe.run(container, {
        runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
      });

      // Assert
      const summary = results.violations
        .map((v) => `${v.id} (${v.nodes.length})`)
        .join(', ');
      expect(results.violations, `accessibility violations: ${summary}`).toEqual([]);
    },
  );
});
