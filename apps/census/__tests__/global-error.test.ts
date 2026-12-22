// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setReporter } from '@gate/logger';
import { THEME_STORAGE_KEY } from '@gate/ui';

import GlobalError from '@/app/global-error';
import { ERROR_ACTION, ERROR_NOTE, SITE_TITLE } from '@/lib/site.ts';

/**
 * The boundary that replaces the root layout: the document it restates, what it
 * says, who it tells, and the theme it re-applies. The shape of
 * apps/manual/__tests__/global-error.test.ts, which says why the root is the
 * `document` itself and why the reporter is injected.
 */

// React's `act` refuses to flush effects unless the environment declares itself.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A layout throw as React hands one to the boundary, digest and all. */
const thrown = Object.assign(new Error('ENOENT: apps/census/measurement.json'), {
  digest: '3301947752',
});

const other = Object.assign(new Error('Invalid history: apps/census/history.json'), {
  digest: '0918273645',
});

const render = () =>
  renderToStaticMarkup(createElement(GlobalError, { error: thrown, retry: vi.fn() }));

let mounted: Root | undefined;

/** Mounts the boundary as the document; `rerender` exercises the effect's key. */
function mount(error: Error, retry: () => void = vi.fn()) {
  const root = createRoot(document);
  mounted = root;

  const rerender = (next: Error): void => {
    act(() => {
      root.render(createElement(GlobalError, { error: next, retry }));
    });
  };

  rerender(error);

  return { rerender };
}

beforeEach(() => {
  // To the logger a test run looks like `next dev`, so `logger.error` prints as
  // well as reports. Silenced, never asserted on.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  if (mounted) {
    const root = mounted;
    act(() => root.unmount());
    mounted = undefined;
  }
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  setReporter(() => {});
  vi.restoreAllMocks();
});

describe('app/global-error.tsx', () => {
  it('restates the document, titled for the site', () => {
    // Arrange & Act
    const html = render();

    // Assert
    expect(html).toMatch(/^<html lang="en">/);
    expect(html).toContain(`<title>${SITE_TITLE}</title>`);
    expect(html).toContain('<main class="census-main">');
  });

  it('names the failure and offers the way on', () => {
    // Arrange & Act
    const html = render();

    // Assert
    expect(html).toContain(`>${SITE_TITLE}</h1>`);
    expect(html).toContain(ERROR_NOTE);
    expect(html).toMatch(new RegExp(`<button[^>]*>${ERROR_ACTION}</button>`));
  });

  // In development React forwards the real message, so printing it would leak a path.
  it('prints neither the thrown message nor the digest', () => {
    // Arrange & Act
    const html = render();

    // Assert
    expect(html).not.toContain('ENOENT');
    expect(html).not.toContain(thrown.digest);
  });

  it('hands the button straight to retry', () => {
    // Arrange
    const retry = vi.fn();
    mount(thrown, retry);

    // Act
    act(() => {
      document
        .querySelector('button')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // Assert
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('does not retry on its own', () => {
    // Arrange
    const retry = vi.fn();

    // Act
    mount(thrown, retry);

    // Assert
    expect(retry).not.toHaveBeenCalled();
  });

  it('hands the reporter the Error object itself, once', () => {
    // Arrange
    const report = vi.fn();
    setReporter(report);

    // Act
    mount(thrown);

    // Assert
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]?.[0]).toBe(thrown);
  });

  it('does not report again when the same failure re-renders', () => {
    // Arrange
    const report = vi.fn();
    setReporter(report);
    const { rerender } = mount(thrown);

    // Act
    rerender(thrown);

    // Assert
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('reports again when the failure changes', () => {
    // Arrange
    const report = vi.fn();
    setReporter(report);
    const { rerender } = mount(thrown);

    // Act
    rerender(other);

    // Assert
    expect(report).toHaveBeenCalledTimes(2);
    expect(report.mock.calls[1]?.[0]).toBe(other);
  });

  // The layout's inline script cannot run in a document React built, so the
  // reader's dark choice survives only because the boundary re-applies it.
  it('re-applies a stored dark theme on mount', () => {
    // Arrange
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    // Act
    mount(thrown);

    // Assert
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('leaves the page light when no dark choice is stored', () => {
    // Arrange & Act
    mount(thrown);

    // Assert
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});
