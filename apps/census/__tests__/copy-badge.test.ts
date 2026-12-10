// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CopyBadge } from '@/components/CopyBadge';
import { COPIED_MS } from '@/components/useCopyOutcome';

const COMMAND = '/sc:test packages/logger/src/bugsink.ts --type unit --coverage';

/**
 * A file's Coverage pill in the Files table: clicking it copies the file's
 * `/sc:test` command and says so through a visually hidden status for COPIED_MS.
 */
describe('CopyBadge', () => {
  let host: HTMLDivElement;
  let root: Root;
  const writeText = vi.fn<(text: string) => Promise<void>>();

  beforeEach(() => {
    vi.useFakeTimers();
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  const mount = () =>
    act(() =>
      root.render(
        createElement(CopyBadge, {
          tone: 'success',
          command: COMMAND,
          file: 'bugsink.ts',
          value: '96.6%',
        }),
      ),
    );
  const button = () => host.querySelector('button')!;
  const badge = () => host.querySelector('.ds-badge')!;
  const status = () => host.querySelector('[role="status"]')!;

  it('draws the plain pill at rest, named by its value then its file, with an empty status', () => {
    // Arrange & Act
    mount();

    // Assert
    expect(button().getAttribute('aria-label')).toBe(
      '96.6%, copy /sc:test command for bugsink.ts',
    );
    expect(button().title).toBe(COMMAND);
    expect(badge().className).toBe('ds-badge ds-badge--success');
    expect(badge().textContent).toBe('96.6%');
    expect(host.querySelector('svg')).toBeNull();
    expect(status().textContent).toBe('');
  });

  it("copies the file's command and announces it", async () => {
    // Arrange
    mount();

    // Act
    await act(async () => button().click());

    // Assert
    expect(writeText).toHaveBeenCalledWith(COMMAND);
    expect(status().textContent).toBe('Command copied');
    expect(status().className).toBe('ds-visually-hidden');
    expect(badge().className).toContain('census-copy-prompt--copied');
    expect(host.querySelector('.census-copy-badge__check svg')).not.toBeNull();
  });

  it('goes back to the plain pill once COPIED_MS has passed', async () => {
    // Arrange
    mount();
    await act(async () => button().click());

    // Act
    act(() => vi.advanceTimersByTime(COPIED_MS));

    // Assert
    expect(status().textContent).toBe('');
    expect(badge().className).not.toContain('census-copy-prompt--copied');
    expect(host.querySelector('svg')).toBeNull();
  });

  it('says the copy failed when the clipboard refuses and there is no fallback', async () => {
    // Arrange
    writeText.mockRejectedValue(new Error('denied'));
    mount();

    // Act
    await act(async () => button().click());

    // Assert
    expect(status().textContent).toBe('Copy failed — select the command and copy it');
  });
});
