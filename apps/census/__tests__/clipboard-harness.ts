import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, vi } from 'vitest';

/**
 * The page every census copy control is tested on: fake timers, so COPIED_MS
 * can pass on demand; a clipboard whose `writeText` the test reads and can make
 * refuse; and a fresh React root on a host in the body, unmounted after each
 * case. Call it once at the top of a `describe`, in a jsdom file.
 */
export function clipboardHarness() {
  const writeText = vi.fn<(text: string) => Promise<void>>();
  let host: HTMLDivElement;
  let root: Root;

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

  return {
    writeText,
    /** Renders `element` into the case's root. */
    render: (element: ReactElement) => act(() => root.render(element)),
    /** The first element under the host matching `selector`, or null; an HTMLElement unless told. */
    find: <E extends Element = HTMLElement>(selector: string) =>
      host.querySelector<E>(selector),
  };
}
