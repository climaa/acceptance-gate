// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GapList } from '@/components/GapList';
import { NO_FILTER, gapRows } from '@/lib/filter.ts';
import { sample } from './sample';

const GAPS = gapRows(sample().measurement);

/**
 * The home's gap list narrows to a workspace in the browser and folds after its
 * first ten rows; a link to a folded row unfolds the list rather than land nowhere.
 */
describe('GapList', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    // jsdom lays nothing out, so it has no scrollIntoView to call.
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    window.location.hash = '';
    window.history.replaceState(null, '', '/');
  });

  const rows = () => [...host.querySelectorAll('.census-gap')];
  const button = (name: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent === name);
  const render = (filter = NO_FILTER, gaps = GAPS) =>
    act(() => root.render(createElement(GapList, { gaps, filter })));

  it('shows ten gaps and a button for the rest', () => {
    // Act
    render();

    // Assert
    expect(rows()).toHaveLength(10);
    expect(button('Show 47 more gaps')).toBeDefined();
    expect(button('All')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('shows every gap once the button is pressed', () => {
    // Arrange
    render();

    // Act
    act(() => button('Show 47 more gaps')!.click());

    // Assert
    expect(rows()).toHaveLength(57);
    expect(button('Show 47 more gaps')).toBeUndefined();
  });

  it("narrows to one workspace's gaps, counting each group by what it keeps", () => {
    // Arrange
    render();

    // Act
    act(() => button('manual 9')!.click());

    // Assert
    expect(rows()).toHaveLength(9);
    expect(
      new Set(rows().map((r) => r.querySelector('.census-gap__workspace')?.textContent)),
    ).toEqual(new Set(['@gate/manual']));
    expect(host.querySelector('.census-gaps__dimension')?.textContent).toBe('Code 1');
    expect(button('Show 47 more gaps')).toBeUndefined();
  });

  it('keeps the count of every gap the address keeps, whichever workspace is chosen', () => {
    // Arrange
    render();

    // Act
    act(() => button('manual 9')!.click());

    // Assert
    expect(host.querySelector('.census-gaps__title')?.textContent).toBe('Gaps 57');
  });

  it('draws no workspace filter when every gap sits in one workspace', () => {
    // Act
    render(
      NO_FILTER,
      GAPS.filter((g) => g.workspace === '@gate/manual'),
    );

    // Assert
    expect(host.querySelector('[role="group"]')).toBeNull();
  });

  it('unfolds the list and scrolls to the folded gap the address names', async () => {
    // Arrange
    const folded = GAPS.find((g) => g.dimension === 'acceptance')!;
    window.location.hash = folded.anchor;

    // Act
    render();
    await act(() => new Promise((done) => requestAnimationFrame(() => done(undefined))));

    // Assert
    expect(rows()).toHaveLength(57);
    // Setting the hash also queues a hashchange, which follows the same anchor again.
    expect(new Set(vi.mocked(Element.prototype.scrollIntoView).mock.contexts)).toEqual(
      new Set([document.getElementById(folded.anchor)]),
    );
  });

  it('starts on the workspace the address names, as a Stories row links it', () => {
    // Arrange
    window.history.replaceState(null, '', '/?workspace=%40gate%2Fmanual');

    // Act
    render();

    // Assert
    expect(button('manual 9')!.getAttribute('aria-pressed')).toBe('true');
    expect(rows()).toHaveLength(9);
  });
});
