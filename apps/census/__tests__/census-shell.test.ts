// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CensusShell } from '@/components/CensusShell';
import { NO_FILTER } from '@/lib/filter.ts';
import { homeView, shellViewOf } from '@/lib/home.ts';
import type { SearchIndex } from '@/lib/search.ts';
import { sample, SAMPLE_DAY } from './sample';

/**
 * The frame on every route, once it is mounted: ⌘K and the top bar's button
 * open the search palette, an entry closes it and leads on, the menu button
 * folds the column or opens the drawer by the window's width, and the shell
 * says when it has hydrated. The shape of global-error.test.ts beside it.
 *
 * Left out: an entry that leads to GitHub calls `location.assign`, which jsdom
 * does not implement and does not let a test replace, so where it leads cannot
 * be observed here.
 */

// React's `act` refuses to flush effects unless the environment declares itself.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

/** jsdom has no `matchMedia`: one query whose width a case sets and announces. */
const media = {
  matches: false,
  listeners: new Set<() => void>(),
  addEventListener: (_type: string, listener: () => void) =>
    media.listeners.add(listener),
  removeEventListener: (_type: string, listener: () => void) =>
    media.listeners.delete(listener),
};

/** Moves the window across 768px and tells whoever listens. */
const resize = (narrow: boolean) => {
  act(() => {
    media.matches = narrow;
    for (const listener of media.listeners) listener();
  });
};

const GAP_HASH = '#gap-uncovered-file';

const SEARCH: SearchIndex = {
  entries: [{ id: 'gap:1', kind: 'gap', title: 'uncovered file', meta: 'Code' }],
  hrefs: { 'gap:1': GAP_HASH },
};

const measured = shellViewOf(homeView(sample(), SAMPLE_DAY));
const view = measured.state === 'measured' ? { ...measured, search: SEARCH } : measured;

const props = {
  view,
  filter: NO_FILTER,
  release: {
    version: '1.0.0',
    href: 'https://blog.carloslima.dev/changelog?utm_source=census#v1.0.0',
    notes: 'release notes',
  },
  children: createElement('main', { id: 'page' }),
};

let container: HTMLElement;
let mounted: Root | undefined;

function mount() {
  container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  mounted = root;
  act(() => root.render(createElement(CensusShell, props)));
  return root;
}

const palette = () => document.querySelector('[role="dialog"][aria-label="Search"]');
const menu = () => container.querySelector<HTMLElement>('button[aria-label="Sidebar"]');
const searchButton = () =>
  container.querySelector<HTMLElement>('header button[aria-label="Search"]');

const click = (element: Element | null) => {
  act(() => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
};

/** A key pressed on the page; returns the event so a case can read `defaultPrevented`. */
const press = (init: KeyboardEventInit) => {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
};

/** Types into the palette's controlled input as a reader would. */
const type = (text: string) => {
  const input = document.querySelector<HTMLInputElement>('[role="combobox"]');
  if (!input) throw new Error('the palette is not open');
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )?.set;
  act(() => {
    setValue?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

beforeEach(() => {
  media.matches = false;
  media.listeners.clear();
  window.matchMedia = vi.fn(() => media as unknown as MediaQueryList);
});

afterEach(() => {
  if (mounted) {
    const root = mounted;
    act(() => root.unmount());
    mounted = undefined;
  }
  container.remove();
  window.location.hash = '';
  vi.restoreAllMocks();
});

describe('components/CensusShell.tsx · search', () => {
  it.each([
    ['⌘K', { metaKey: true }],
    ['Ctrl+K', { ctrlKey: true }],
  ])(
    '%s opens the palette and keeps the browser’s own from running',
    (_name, modifier) => {
      // Arrange
      mount();

      // Act
      const event = press({ key: 'k', ...modifier });

      // Assert
      expect(palette()).not.toBeNull();
      expect(event.defaultPrevented).toBe(true);
    },
  );

  it('leaves K alone without a modifier', () => {
    // Arrange
    mount();

    // Act
    const event = press({ key: 'k' });

    // Assert
    expect(palette()).toBeNull();
    expect(event.defaultPrevented).toBe(false);
  });

  it('opens the palette from the top bar’s search button', () => {
    // Arrange
    mount();

    // Act
    click(searchButton());

    // Assert
    expect(palette()).not.toBeNull();
  });

  it('stays closed once closed', () => {
    // Arrange
    mount();
    click(searchButton());

    // Act
    click(document.querySelector('button[aria-label="Close search"]'));

    // Assert
    expect(palette()).toBeNull();
  });

  it('closes on a chosen entry and moves the page to a gap’s row', () => {
    // Arrange
    mount();
    click(searchButton());
    type('uncovered');

    // Act
    click(document.querySelector('[role="option"]'));

    // Assert
    expect(palette()).toBeNull();
    expect(window.location.hash).toBe(GAP_HASH);
  });
});

describe('components/CensusShell.tsx · sidebar', () => {
  it('folds the column at desktop width', () => {
    // Arrange
    mount();
    expect(menu()?.getAttribute('aria-expanded')).toBe('true');

    // Act
    click(menu());

    // Assert
    expect(menu()?.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens the drawer below 768px, closed until asked', () => {
    // Arrange
    media.matches = true;
    mount();
    expect(menu()?.getAttribute('aria-expanded')).toBe('false');

    // Act
    click(menu());

    // Assert
    expect(menu()?.getAttribute('aria-expanded')).toBe('true');
  });

  it('shuts the drawer when a wide window narrows past 768px', () => {
    // Arrange
    mount();

    // Act
    resize(true);

    // Assert
    expect(menu()?.getAttribute('aria-expanded')).toBe('false');
  });

  it('does not fold the column when a drawer opened on a phone meets a wide window', () => {
    // Arrange
    media.matches = true;
    mount();
    click(menu());

    // Act
    resize(false);

    // Assert
    expect(menu()?.getAttribute('aria-expanded')).toBe('true');
  });
});

describe('components/CensusShell.tsx · lifecycle', () => {
  it('carries no data-ready in the server’s markup', () => {
    // Arrange
    const shell = createElement(CensusShell, props);

    // Act
    const html = renderToString(shell);

    // Assert
    expect(html).toMatch(/^<div class="census-shell">/);
    expect(html).not.toContain('data-ready');
  });

  it('carries data-ready once mounted', () => {
    // Arrange · the window is wide (beforeEach)

    // Act
    mount();

    // Assert
    expect(container.querySelector('.census-shell')?.hasAttribute('data-ready')).toBe(
      true,
    );
  });

  it('removes its key listener and the media query’s on unmount', () => {
    // Arrange
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const root = mount();
    const onKeyDown = add.mock.calls.find(([type]) => type === 'keydown')?.[1];

    // Act
    act(() => root.unmount());
    mounted = undefined;

    // Assert
    expect(onKeyDown).toBeDefined();
    expect(remove).toHaveBeenCalledWith('keydown', onKeyDown);
    expect(media.listeners.size).toBe(0);
  });
});
