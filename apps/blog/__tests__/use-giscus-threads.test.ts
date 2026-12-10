// @vitest-environment jsdom
import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  threadContainer,
  useGiscusThreads,
  type GiscusThreads,
  type ThreadEvents,
} from '../hooks/useGiscusThreads';
import {
  EMPTY_THREAD_ERROR,
  GISCUS_ORIGIN,
  RELEASE_COMMENTS_ATTRIBUTE,
} from '../lib/giscus';

/**
 * The hook's own bookkeeping: when a mount starts, what ends it, and that it
 * ends once.
 *
 * `changelog-sync-button.test.ts` replaces this hook with a stand-in, and
 * `giscus-threads.test.ts` drives only the loader's placement, so this is the
 * one file that runs the state, the message filter and the timer for real.
 *
 * jsdom never fetches the loader, so nothing here ever mounts an embed on its
 * own. A test that needs a thread puts the iframe in by hand (`mountFrame`) and
 * speaks for giscus by posting from that frame's window (`post`) — the source
 * check is the filter under test, so the message has to come from a real frame.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The hook's timeout, restated so a test reads as the reader's wait. */
const MOUNT_TIMEOUT_MS = 15_000;

let root: Root | null = null;
let threads: GiscusThreads | null = null;

/**
 * A component that does nothing but run the hook and expose it. Declared once:
 * a component declared inside `renderHook` would be a new type on every call,
 * and React would remount it rather than re-render it.
 */
function Probe({ events }: { events: ThreadEvents }) {
  const result = useGiscusThreads(events);
  // Handed out in an effect, not during render: `act` flushes effects before
  // it returns, so a test still reads the result of the latest commit.
  useEffect(() => {
    threads = result;
  });
  return null;
}

/** Renders the hook, or re-renders it with new callbacks once it is mounted. */
function renderHook(events: ThreadEvents): void {
  if (!root) {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  }
  const mounted = root;
  act(() => mounted.render(createElement(Probe, { events })));
}

function unmount(): void {
  const mounted = root;
  root = null;
  act(() => mounted?.unmount());
}

/** The page `/changelog` renders: one empty container per release. */
function renderReleases(...tags: string[]): void {
  document.body.innerHTML = tags
    .map((tag) => `<div ${RELEASE_COMMENTS_ATTRIBUTE}="${tag}"></div>`)
    .join('');
}

/** One release's container, read the way the hook reads it. */
function container(tag: string): HTMLElement {
  const found = threadContainer(tag);
  if (!found) throw new Error(`no container for ${tag}`);
  return found;
}

/** What the hook last returned. Throws rather than hand a test the previous test's. */
function current(): GiscusThreads {
  if (!threads) throw new Error('renderHook has not run in this test');
  return threads;
}

/** Stands in for the embed giscus would have mounted under one release. */
function mountFrame(tag: string): Window {
  const frame = document.createElement('iframe');
  container(tag).append(frame);
  if (!frame.contentWindow) throw new Error('jsdom gave the frame no window');
  return frame.contentWindow;
}

/** A message on the page's channel, as a giscus frame posts it. */
function post(data: unknown, source: Window | null, origin = GISCUS_ORIGIN): void {
  act(() => {
    dispatchEvent(new MessageEvent('message', { data, origin, source }));
  });
}

const MOUNTED = { giscus: { discussion: { totalCommentCount: 0 } } };
const BROKEN = { giscus: { error: 'giscus is not installed on this repository' } };

function spyEvents() {
  return {
    onStarted: vi.fn<ThreadEvents['onStarted']>(),
    onSettled: vi.fn<ThreadEvents['onSettled']>(),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  renderReleases('v1.3.0', 'v1.2.0');
});

afterEach(() => {
  unmount();
  threads = null;
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('opening a release thread', () => {
  it('marks the release loading and says the mount has begun', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);

    // Act
    act(() => current().open('v1.3.0'));

    // Assert
    expect(current().statuses).toEqual({ 'v1.3.0': 'loading' });
    expect(events.onStarted).toHaveBeenCalledWith('v1.3.0');
    expect(container('v1.3.0').querySelectorAll('script')).toHaveLength(1);
  });

  it('does nothing for a release the page has no container for', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);

    // Act
    act(() => current().open('v0.9.0'));

    // Assert
    expect(current().statuses).toEqual({});
    expect(events.onStarted).not.toHaveBeenCalled();
  });

  it('injects one loader when a release is pressed twice in one task', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);

    // Act
    act(() => {
      current().open('v1.3.0');
      current().open('v1.3.0');
    });

    // Assert
    expect(container('v1.3.0').querySelectorAll('script')).toHaveLength(1);
    expect(events.onStarted).toHaveBeenCalledTimes(1);
  });

  it('clears what a timed-out attempt left before retrying', () => {
    // Arrange
    renderHook(spyEvents());
    act(() => current().open('v1.3.0'));
    mountFrame('v1.3.0');
    act(() => vi.advanceTimersByTime(MOUNT_TIMEOUT_MS));

    // Act
    act(() => current().open('v1.3.0'));

    // Assert
    expect(container('v1.3.0').querySelectorAll('iframe')).toHaveLength(0);
    expect(container('v1.3.0').querySelectorAll('script')).toHaveLength(1);
    expect(current().statuses['v1.3.0']).toBe('loading');
  });
});

describe('settling a mount', () => {
  it('is ready when its own frame says the thread arrived', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    act(() => current().open('v1.3.0'));
    const frame = mountFrame('v1.3.0');

    // Act
    post(MOUNTED, frame);

    // Assert
    expect(current().statuses['v1.3.0']).toBe('ready');
    expect(events.onSettled).toHaveBeenCalledExactlyOnceWith('v1.3.0', 'ready');
  });

  it('is ready when giscus reports a thread with no discussion yet', () => {
    // Arrange
    renderHook(spyEvents());
    act(() => current().open('v1.3.0'));
    const frame = mountFrame('v1.3.0');

    // Act
    post({ giscus: { error: EMPTY_THREAD_ERROR } }, frame);

    // Assert
    expect(current().statuses['v1.3.0']).toBe('ready');
  });

  it('fails at once when giscus says it will not render the thread', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    act(() => current().open('v1.3.0'));
    const frame = mountFrame('v1.3.0');

    // Act
    post(BROKEN, frame);

    // Assert
    expect(current().statuses['v1.3.0']).toBe('failed');
    expect(events.onSettled).toHaveBeenCalledExactlyOnceWith('v1.3.0', 'failed');
  });

  it('fails when the loader script does not load', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    act(() => current().open('v1.3.0'));
    const script = container('v1.3.0').querySelector('script');

    // Act
    act(() => {
      script?.dispatchEvent(new Event('error'));
    });

    // Assert
    expect(current().statuses['v1.3.0']).toBe('failed');
    expect(events.onSettled).toHaveBeenCalledExactlyOnceWith('v1.3.0', 'failed');
  });

  it('fails when nothing has answered after fifteen seconds', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    act(() => current().open('v1.3.0'));

    // Act
    act(() => vi.advanceTimersByTime(MOUNT_TIMEOUT_MS));

    // Assert
    expect(current().statuses['v1.3.0']).toBe('failed');
    expect(events.onSettled).toHaveBeenCalledExactlyOnceWith('v1.3.0', 'failed');
  });

  it('settles once when the loader errors after the timeout', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    act(() => current().open('v1.3.0'));
    const script = container('v1.3.0').querySelector('script');
    act(() => vi.advanceTimersByTime(MOUNT_TIMEOUT_MS));

    // Act
    act(() => {
      script?.dispatchEvent(new Event('error'));
    });

    // Assert
    expect(current().statuses['v1.3.0']).toBe('failed');
    expect(events.onSettled).toHaveBeenCalledExactlyOnceWith('v1.3.0', 'failed');
  });

  it('is still loading a moment before the timeout', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    act(() => current().open('v1.3.0'));

    // Act
    act(() => vi.advanceTimersByTime(MOUNT_TIMEOUT_MS - 1));

    // Assert
    expect(current().statuses['v1.3.0']).toBe('loading');
    expect(events.onSettled).not.toHaveBeenCalled();
  });

  it('keeps a thread that landed before the timeout as ready', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    act(() => current().open('v1.3.0'));
    post(MOUNTED, mountFrame('v1.3.0'));

    // Act
    act(() => vi.advanceTimersByTime(MOUNT_TIMEOUT_MS));

    // Assert
    expect(current().statuses['v1.3.0']).toBe('ready');
    expect(events.onSettled).toHaveBeenCalledTimes(1);
  });

  it('reports to the callbacks of the latest render', () => {
    // Arrange
    const first = spyEvents();
    const second = spyEvents();
    renderHook(first);
    act(() => current().open('v1.3.0'));
    renderHook(second);

    // Act
    act(() => vi.advanceTimersByTime(MOUNT_TIMEOUT_MS));

    // Assert
    expect(first.onSettled).not.toHaveBeenCalled();
    expect(second.onSettled).toHaveBeenCalledExactlyOnceWith('v1.3.0', 'failed');
  });
});

describe('messages that answer for no mount', () => {
  it('ignores a message from another origin', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    act(() => current().open('v1.3.0'));
    const frame = mountFrame('v1.3.0');

    // Act
    post(MOUNTED, frame, 'https://example.com');

    // Assert
    expect(current().statuses['v1.3.0']).toBe('loading');
    expect(events.onSettled).not.toHaveBeenCalled();
  });

  it('ignores a giscus message that settles nothing', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    act(() => current().open('v1.3.0'));
    const frame = mountFrame('v1.3.0');

    // Act
    post({ giscus: { resizeHeight: 480 } }, frame);

    // Assert
    expect(current().statuses['v1.3.0']).toBe('loading');
    expect(events.onSettled).not.toHaveBeenCalled();
  });

  it("does not let an open thread's traffic answer for another release", () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    const older = mountFrame('v1.2.0');
    act(() => current().open('v1.3.0'));
    mountFrame('v1.3.0');

    // Act
    post(MOUNTED, older);

    // Assert
    expect(current().statuses['v1.3.0']).toBe('loading');
    expect(events.onSettled).not.toHaveBeenCalled();
  });

  it('ignores a message once its mount has already settled', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    act(() => current().open('v1.3.0'));
    const frame = mountFrame('v1.3.0');
    post(MOUNTED, frame);

    // Act
    post(BROKEN, frame);

    // Assert
    expect(current().statuses['v1.3.0']).toBe('ready');
    expect(events.onSettled).toHaveBeenCalledTimes(1);
  });
});

describe('leaving the page', () => {
  it('leaves no timer to report a mount after unmount', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    act(() => current().open('v1.3.0'));
    unmount();

    // Act
    vi.advanceTimersByTime(MOUNT_TIMEOUT_MS);

    // Assert
    expect(events.onSettled).not.toHaveBeenCalled();
  });

  /**
   * Not the same claim as the case above. Clearing the pending map alone
   * already keeps a stray timer from reporting, because `settle` finds no tag;
   * this is the part that stops the timers themselves.
   */
  it('cancels every pending timer on unmount', () => {
    // Arrange
    renderHook(spyEvents());
    act(() => {
      current().open('v1.3.0');
      current().open('v1.2.0');
    });

    // Act
    unmount();

    // Assert
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops listening for messages after unmount', () => {
    // Arrange
    const events = spyEvents();
    renderHook(events);
    act(() => current().open('v1.3.0'));
    const frame = mountFrame('v1.3.0');
    unmount();

    // Act
    post(MOUNTED, frame);

    // Assert
    expect(events.onSettled).not.toHaveBeenCalled();
  });
});
