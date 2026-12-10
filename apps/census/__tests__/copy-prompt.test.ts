// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CopyPrompt } from '@/components/CopyPrompt';
import { COPIED_MS } from '@/components/useCopyOutcome';

/**
 * One row of "routes without loading": the button copies the row's prompt,
 * says so through a status for COPIED_MS, then goes back to the clipboard.
 */
describe('CopyPrompt', () => {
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
        createElement(
          CopyPrompt,
          { app: 'blog', prompt: '/sc:implement blog' },
          'blog: /',
        ),
      ),
    );
  const button = () => host.querySelector('button')!;
  const status = () => host.querySelector('[role="status"]')!;

  it('names the app in the button and starts with an empty status', () => {
    // Arrange & Act
    mount();

    // Assert
    expect(button().getAttribute('aria-label')).toBe(
      'Copy /sc:implement prompt for blog',
    );
    expect(status().textContent).toBe('');
  });

  it("copies the row's prompt and announces it", async () => {
    // Arrange
    mount();

    // Act
    await act(async () => button().click());

    // Assert
    expect(writeText).toHaveBeenCalledWith('/sc:implement blog');
    expect(status().textContent).toBe('Prompt copied');
    expect(button().className).toContain('census-copy-prompt--copied');
  });

  it('goes back to the clipboard once COPIED_MS has passed', async () => {
    // Arrange
    mount();
    await act(async () => button().click());

    // Act
    act(() => vi.advanceTimersByTime(COPIED_MS));

    // Assert
    expect(status().textContent).toBe('');
    expect(button().className).not.toContain('census-copy-prompt--copied');
  });

  it('says the copy failed when the clipboard refuses and there is no fallback', async () => {
    // Arrange
    writeText.mockRejectedValue(new Error('denied'));
    mount();

    // Act
    await act(async () => button().click());

    // Assert
    expect(status().textContent).toBe('Copy failed — select the prompt and copy it');
  });

  describe('at the end of a gap row', () => {
    const mountGap = () =>
      act(() =>
        root.render(
          createElement(CopyPrompt, {
            app: '@gate/ui: Stack has no story',
            prompt: '/sc:implement add a story for Stack',
            label: 'Copy /sc:implement prompt for "@gate/ui: Stack has no story"',
            statusClassName: 'ds-visually-hidden',
          }),
        ),
      );

    it('takes the name it is given and draws no route list', () => {
      // Arrange & Act
      mountGap();

      // Assert
      expect(button().getAttribute('aria-label')).toBe(
        'Copy /sc:implement prompt for "@gate/ui: Stack has no story"',
      );
      expect(host.querySelector('.census-routes__routes')).toBeNull();
    });

    it('announces the copy through a visually hidden status', async () => {
      // Arrange
      mountGap();

      // Act
      await act(async () => button().click());

      // Assert
      expect(writeText).toHaveBeenCalledWith('/sc:implement add a story for Stack');
      expect(status().className).toBe('ds-visually-hidden');
      expect(status().textContent).toBe('Prompt copied');
    });
  });

  describe('outside a secure context, where navigator.clipboard is undefined', () => {
    const execCommand = vi.fn<(command: string) => boolean>();

    beforeEach(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: undefined,
      });
      Object.defineProperty(document, 'execCommand', {
        configurable: true,
        value: execCommand,
      });
    });

    afterEach(() => {
      Reflect.deleteProperty(document, 'execCommand');
    });

    it('copies through the fallback and announces it', async () => {
      // Arrange
      execCommand.mockReset().mockReturnValue(true);
      mount();

      // Act
      await act(async () => button().click());

      // Assert
      expect(status().textContent).toBe('Prompt copied');
      expect(execCommand).toHaveBeenCalledWith('copy');
    });

    it('says the copy failed when the fallback fails too', async () => {
      // Arrange
      execCommand.mockReset().mockReturnValue(false);
      mount();

      // Act
      await act(async () => button().click());

      // Assert
      expect(status().textContent).toBe('Copy failed — select the prompt and copy it');
      expect(button().className).not.toContain('census-copy-prompt--copied');
    });

    it('empties the failure once COPIED_MS has passed', async () => {
      // Arrange
      execCommand.mockReset().mockReturnValue(false);
      mount();
      await act(async () => button().click());

      // Act
      act(() => vi.advanceTimersByTime(COPIED_MS));

      // Assert
      expect(status().textContent).toBe('');
    });
  });
});
