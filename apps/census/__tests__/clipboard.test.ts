// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { copyText } from '@/lib/clipboard.ts';

/**
 * copyText uses the Async Clipboard API where it exists and falls back to
 * execCommand('copy') where it does not: a plain-HTTP LAN origin.
 */
describe('copyText', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();
  const execCommand = vi.fn<(command: string) => boolean>();
  let selectedWhenCopying: string | null;

  const setClipboard = (value: unknown) =>
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value });

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    selectedWhenCopying = null;
    execCommand.mockReset().mockImplementation(() => {
      const textarea = document.querySelector('textarea');
      if (textarea) {
        selectedWhenCopying = textarea.value.slice(
          textarea.selectionStart,
          textarea.selectionEnd,
        );
      }
      return true;
    });
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: execCommand,
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(document, 'execCommand');
    document.body.innerHTML = '';
  });

  it('writes through navigator.clipboard when it exists', async () => {
    setClipboard({ writeText });

    const copied = await copyText('a gap title');

    expect(writeText).toHaveBeenCalledWith('a gap title');
    expect(execCommand).not.toHaveBeenCalled();
    expect(copied).toBe(true);
  });

  it('copies a selected textarea when navigator.clipboard is undefined', async () => {
    setClipboard(undefined);

    const copied = await copyText('a gap title');

    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(selectedWhenCopying).toBe('a gap title');
    expect(copied).toBe(true);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('falls back to execCommand when writeText rejects', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    setClipboard({ writeText });

    const copied = await copyText('a gap title');

    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(copied).toBe(true);
  });

  it('resolves false, leaving no textarea, when both paths fail', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    execCommand.mockReturnValue(false);
    setClipboard({ writeText });

    const copied = await copyText('a gap title');

    expect(copied).toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('resolves false when execCommand throws', async () => {
    setClipboard(undefined);
    execCommand.mockImplementation(() => {
      throw new Error('unsupported');
    });

    const copied = await copyText('a gap title');

    expect(copied).toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('gives focus back to the element that had it', async () => {
    setClipboard(undefined);
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();

    await copyText('a gap title');

    expect(document.activeElement).toBe(button);
  });
});
