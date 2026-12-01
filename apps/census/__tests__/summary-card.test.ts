// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SummaryCard } from '@/components/SummaryCard';

const DATA = {
  caption: 'What changed and what to file first.',
  highlights: [
    { tone: 'alert', text: 'Visual is the widest gap.' },
    { tone: 'code', text: 'Most red coverage is unmeasured.' },
  ],
} as Parameters<typeof SummaryCard>[0]['data'];

/**
 * The home's Summary starts collapsed and its chevron opens it; the button says
 * which state it is in through aria-expanded, and points at the list it opens.
 */
describe('SummaryCard', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const card = () => host.querySelector('section')!;
  const toggle = () => host.querySelector('button')!;

  it('starts collapsed, with a button that names the list it opens', () => {
    // Arrange / Act
    act(() => root.render(createElement(SummaryCard, { data: DATA })));

    // Assert
    expect(card().classList.contains('census-summary--open')).toBe(false);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().getAttribute('aria-label')).toBe('Show the full summary');
    expect(
      host.querySelector(`#${CSS.escape(toggle().getAttribute('aria-controls')!)}`),
    ).toBe(host.querySelector('ul'));
  });

  it('opens on a click and collapses on the next', () => {
    // Arrange
    act(() => root.render(createElement(SummaryCard, { data: DATA })));

    // Act
    act(() => toggle().click());

    // Assert
    expect(card().classList.contains('census-summary--open')).toBe(true);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(toggle().getAttribute('aria-label')).toBe('Collapse the summary');

    act(() => toggle().click());
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('starts open when a story asks it to', () => {
    // Arrange / Act
    act(() => root.render(createElement(SummaryCard, { data: DATA, defaultOpen: true })));

    // Assert
    expect(card().classList.contains('census-summary--open')).toBe(true);
  });
});
