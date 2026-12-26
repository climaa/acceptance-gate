// @vitest-environment jsdom
import { THEME_STORAGE_KEY } from '@gate/ui';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import NotFound from '@/app/not-found';
import { StoredTheme } from '@/components/StoredTheme';

/**
 * A miss's document is built in the browser, without the mark the layout's
 * inline script left on `<html>`: the page puts the reader's theme back itself.
 */
describe('StoredTheme', () => {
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
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it('marks the document dark for a reader who chose dark', () => {
    // Arrange
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    // Act
    act(() => root.render(createElement(StoredTheme)));

    // Assert
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('leaves the document unmarked for a reader who chose light', () => {
    // Arrange
    localStorage.setItem(THEME_STORAGE_KEY, 'light');

    // Act
    act(() => root.render(createElement(StoredTheme)));

    // Assert
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('keeps a mark something else put there when nothing is stored', () => {
    // Arrange: a story's dark theme, in Storybook
    document.documentElement.dataset.theme = 'dark';

    // Act
    act(() => root.render(createElement(StoredTheme)));

    // Assert
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('is part of the page every miss renders', () => {
    // Arrange
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    // Act
    act(() => root.render(createElement(NotFound)));

    // Assert
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
