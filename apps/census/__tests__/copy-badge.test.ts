// @vitest-environment jsdom
import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CopyBadge } from '@/components/CopyBadge';
import { clipboardHarness } from './clipboard-harness';
import { COPIED_MS } from '@/components/useCopyOutcome';

const COMMAND = '/sc:test packages/logger/src/bugsink.ts --type unit --coverage';

/**
 * A file's Coverage, Maintainability or CRAP pill in the Files table: clicking it
 * copies the file's `/sc:test`, `/sc:analyze` or `/sc:improve` command and says so through a visually hidden status for COPIED_MS.
 */
describe('CopyBadge', () => {
  const { writeText, render, find } = clipboardHarness();

  const mount = () =>
    render(
      createElement(CopyBadge, {
        tone: 'success',
        command: COMMAND,
        file: 'bugsink.ts',
        value: '96.6%',
      }),
    );
  const button = () => find('button')!;
  const badge = () => find('.ds-badge')!;
  const status = () => find('[role="status"]')!;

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
    expect(find('svg')).toBeNull();
    expect(status().textContent).toBe('');
  });

  it('names an /sc:analyze command by its own name, after the value', () => {
    // Arrange & Act
    render(
      createElement(CopyBadge, {
        tone: 'success',
        command:
          '/sc:analyze packages/logger/src/bugsink.ts --focus quality --depth deep',
        file: 'bugsink.ts',
        value: '93.6',
      }),
    );

    // Assert
    expect(button().getAttribute('aria-label')).toBe(
      '93.6, copy /sc:analyze command for bugsink.ts',
    );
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
    expect(find('.census-copy-badge__check svg')).not.toBeNull();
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
    expect(find('svg')).toBeNull();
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
