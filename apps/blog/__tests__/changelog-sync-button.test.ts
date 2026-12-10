// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DotLottie } from '@lottiefiles/dotlottie-react';
import type { ThreadEvents } from '../hooks/useGiscusThreads';
import { EVENTS, THEMES, type ThreadStatus } from '../lib/changelog-sync-asset';
import { postGiscusTheme } from '../lib/giscus';
import {
  commentsGoToLabel,
  commentsLoadingLabel,
  commentsLoadLabel,
  commentsRetryLabel,
  COMMENTS_FAILED_NOTE,
  COMMENTS_INVITE,
} from '../lib/site';
import { ChangelogSyncButton } from '../components/ChangelogSyncButton';

/**
 * The comment control on `/changelog`: which release it is about, what a press
 * does from each status, and what the icon is told as threads open and settle.
 *
 * Mounted for real, under jsdom, because every claim here is an effect, a
 * handler or an observer callback — none of which a server render runs. The
 * page test (`changelog.test.ts`) already reads the first render's markup.
 *
 * Three seams are replaced, each with the reason it cannot run here:
 *
 * - `useGiscusThreads`: the real hook injects giscus's script and waits on a
 *   cross-origin iframe. It has its own file (`giscus-threads.test.ts`); here
 *   the statuses and the two callbacks are driven by hand.
 * - `LottieBlock`: the real one loads a wasm player. The stand-in renders
 *   nothing and hands the component a player whose three methods are spies.
 * - `IntersectionObserver` and `matchMedia`: jsdom has neither.
 */

// React's `act` refuses to flush effects unless the environment declares itself.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const giscus = vi.hoisted(() => ({
  statuses: {} as Record<string, ThreadStatus>,
  open: vi.fn<(tag: string) => void>(),
  events: null as ThreadEvents | null,
}));

const player = vi.hoisted(() => ({
  instance: {
    stateMachineFireEvent: vi.fn<(event: string) => void>(),
    stateMachineOverrideState: vi.fn<(state: string, immediate: boolean) => void>(),
    setTheme: vi.fn<(theme: string) => void>(),
  },
  onReady: undefined as ((instance: DotLottie) => void) | undefined,
  onTeardown: undefined as (() => void) | undefined,
}));

vi.mock('@/hooks/useGiscusThreads', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useGiscusThreads')>();
  return {
    ...actual,
    useGiscusThreads: (events: ThreadEvents) => {
      giscus.events = events;
      return { statuses: giscus.statuses, open: giscus.open };
    },
  };
});

vi.mock('../components/LottieBlock', () => ({
  LottieBlock: (props: { onReady?: () => void; onTeardown?: () => void }) => {
    player.onReady = props.onReady;
    player.onTeardown = props.onTeardown;
    return null;
  },
}));

vi.mock('@/lib/giscus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/giscus')>()),
  postGiscusTheme: vi.fn(),
}));

/** The one observer the control creates, with a way to say what is on screen. */
class FakeIntersectionObserver {
  static current: FakeIntersectionObserver | null = null;
  readonly observed: Element[] = [];

  constructor(private readonly callback: IntersectionObserverCallback) {
    FakeIntersectionObserver.current = this;
  }

  observe(target: Element): void {
    this.observed.push(target);
  }

  disconnect(): void {}

  report(changes: Record<string, boolean>): void {
    const entries = Object.entries(changes).map(([id, isIntersecting]) => ({
      target: document.getElementById(id) as Element,
      isIntersecting,
    }));
    this.callback(entries as IntersectionObserverEntry[], this as never);
  }
}

const TAGS = ['v1.3.0', 'v1.2.0'];

let reducedMotion = false;
let scrollIntoView: ReturnType<typeof vi.fn>;
let root: Root | null = null;
let host: HTMLDivElement;

/** The page `/changelog` renders: one article per release, its thread box inside. */
function renderReleases(...tags: string[]): void {
  document.body.innerHTML = tags
    .map(
      (tag) =>
        `<article id="${tag}"><div data-release-comments="${tag}"><iframe></iframe></div></article>`,
    )
    .join('');
}

/** Renders (or re-renders) the control over these releases and statuses. */
function mount(statuses: Record<string, ThreadStatus> = {}, releases = TAGS): void {
  giscus.statuses = statuses;
  if (!root) {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  }
  const current = root;
  act(() => {
    current.render(
      createElement(ChangelogSyncButton, {
        releases: releases.map((tag) => ({ tag })),
      }),
    );
  });
}

/** The player finishing its load, as `LottieBlock` reports it. */
function playerReady(): void {
  act(() => player.onReady?.(player.instance as unknown as DotLottie));
}

function button(): HTMLButtonElement {
  return host.querySelector('button') as HTMLButtonElement;
}

function press(): void {
  act(() => {
    button().dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function onScreen(changes: Record<string, boolean>): void {
  act(() => FakeIntersectionObserver.current?.report(changes));
}

function threadBox(tag: string): HTMLElement {
  return document.querySelector(`[data-release-comments="${tag}"]`) as HTMLElement;
}

beforeEach(() => {
  reducedMotion = false;
  renderReleases(...TAGS);
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: reducedMotion })),
  );
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView as never;
});

afterEach(() => {
  if (root) {
    const current = root;
    act(() => current.unmount());
    root = null;
  }
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  delete document.documentElement.dataset.theme;
  document.body.innerHTML = '';
  giscus.events = null;
  player.onReady = undefined;
  player.onTeardown = undefined;
  FakeIntersectionObserver.current = null;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('what a press does', () => {
  it('opens the thread of the release on screen when none is open', () => {
    // Arrange
    mount();

    // Act
    press();

    // Assert
    expect(giscus.open).toHaveBeenCalledWith('v1.3.0');
    expect(button().getAttribute('aria-label')).toBe(commentsLoadLabel('v1.3.0'));
  });

  it('does nothing while the thread is loading', () => {
    // Arrange
    mount({ 'v1.3.0': 'loading' });

    // Act
    press();

    // Assert
    expect(giscus.open).not.toHaveBeenCalled();
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(button().getAttribute('aria-busy')).toBe('true');
    expect(button().getAttribute('aria-label')).toBe(commentsLoadingLabel('v1.3.0'));
  });

  it('moves the reader to an open thread instead of loading it again', () => {
    // Arrange
    mount({ 'v1.3.0': 'ready' });
    playerReady();
    player.instance.stateMachineFireEvent.mockClear();

    // Act
    press();

    // Assert
    expect(giscus.open).not.toHaveBeenCalled();
    expect(player.instance.stateMachineFireEvent).not.toHaveBeenCalled();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
    expect(threadBox('v1.3.0').hasAttribute('data-arrived')).toBe(true);
    expect(button().getAttribute('aria-label')).toBe(commentsGoToLabel('v1.3.0'));
  });

  it('retries after a failure, and says it failed instead of inviting', () => {
    // Arrange
    mount({ 'v1.3.0': 'failed' });

    // Act
    press();

    // Assert
    expect(giscus.open).toHaveBeenCalledWith('v1.3.0');
    expect(button().getAttribute('aria-label')).toBe(commentsRetryLabel('v1.3.0'));
    expect(host.textContent).not.toContain(COMMENTS_INVITE);
    const note = host.querySelector('[role="status"]') as HTMLElement;
    expect(note.textContent).toBe(COMMENTS_FAILED_NOTE);
    expect(button().getAttribute('aria-describedby')).toBe(note.id);
  });

  it('describes itself by the invitation while nothing has failed', () => {
    // Arrange
    mount();

    // Act
    const described = document.getElementById(
      button().getAttribute('aria-describedby') ?? '',
    );

    // Assert
    expect(described?.textContent).toBe(COMMENTS_INVITE);
    expect(host.querySelector('[role="status"]')?.textContent).toBe('');
  });

  it('scrolls to nothing when the release has no thread box on the page', () => {
    // Arrange
    mount({ 'v9.9.9': 'ready' }, ['v9.9.9']);

    // Act
    press();

    // Assert
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(giscus.open).not.toHaveBeenCalled();
  });
});

describe('the arrival mark', () => {
  it('lands without sliding or pulsing for a reader who asked for less motion', () => {
    // Arrange
    reducedMotion = true;
    mount({ 'v1.3.0': 'ready' });

    // Act
    press();

    // Assert
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
    expect(threadBox('v1.3.0').hasAttribute('data-arrived')).toBe(false);
  });

  it('clears itself once the pulse has played', () => {
    // Arrange
    mount({ 'v1.3.0': 'ready' });
    press();

    // Act
    threadBox('v1.3.0').dispatchEvent(new Event('animationend'));

    // Assert
    expect(threadBox('v1.3.0').hasAttribute('data-arrived')).toBe(false);
  });
});

describe('which release the control is about', () => {
  it('watches every release on the page', () => {
    // Arrange
    mount();

    // Act
    const observed = FakeIntersectionObserver.current?.observed.map((el) => el.id);

    // Assert
    expect(observed).toEqual(TAGS);
  });

  it('follows the first release on screen in document order', () => {
    // Arrange
    mount();

    // Act
    onScreen({ 'v1.2.0': true });
    const lower = button().getAttribute('aria-label');
    onScreen({ 'v1.3.0': true });
    const both = button().getAttribute('aria-label');

    // Assert
    expect(lower).toBe(commentsLoadLabel('v1.2.0'));
    expect(both).toBe(commentsLoadLabel('v1.3.0'));
  });

  it('keeps the last answer when nothing is on screen', () => {
    // Arrange
    mount();
    onScreen({ 'v1.2.0': true });

    // Act
    onScreen({ 'v1.2.0': false });

    // Assert
    expect(button().getAttribute('aria-label')).toBe(commentsLoadLabel('v1.2.0'));
  });

  it("jumps the icon to the new release's state rather than keeping the old one's", () => {
    // Arrange
    mount({ 'v1.3.0': 'ready' });
    playerReady();
    player.instance.stateMachineOverrideState.mockClear();

    // Act
    onScreen({ 'v1.2.0': true });

    // Assert
    expect(player.instance.stateMachineOverrideState).toHaveBeenCalledWith(
      's-idle',
      true,
    );
    expect(button().dataset.status).toBe('idle');
  });

  it('leaves the icon alone on a render that did not change the release', () => {
    // Arrange
    mount();
    playerReady();

    // Act
    mount({ 'v1.3.0': 'loading' });

    // Assert
    expect(player.instance.stateMachineOverrideState).not.toHaveBeenCalled();
  });
});

describe('what the icon is told as a thread opens and settles', () => {
  it('plays the press when the mount starts for the release on screen', () => {
    // Arrange
    mount();
    playerReady();

    // Act
    act(() => giscus.events?.onStarted('v1.3.0'));

    // Assert
    expect(player.instance.stateMachineFireEvent).toHaveBeenCalledWith(EVENTS.click);
  });

  it('stays quiet about a mount for a release the reader has left', () => {
    // Arrange
    mount();
    playerReady();

    // Act
    act(() => giscus.events?.onStarted('v1.2.0'));
    act(() => giscus.events?.onSettled('v1.2.0', 'ready'));

    // Assert
    expect(player.instance.stateMachineFireEvent).not.toHaveBeenCalled();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('plays the check and takes the reader to the thread when it mounts', () => {
    // Arrange
    mount();
    playerReady();

    // Act
    act(() => giscus.events?.onSettled('v1.3.0', 'ready'));

    // Assert
    expect(player.instance.stateMachineFireEvent).toHaveBeenCalledWith(EVENTS.syncOk);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('plays the cross and stays put when the mount fails', () => {
    // Arrange
    mount();
    playerReady();

    // Act
    act(() => giscus.events?.onSettled('v1.3.0', 'failed'));

    // Assert
    expect(player.instance.stateMachineFireEvent).toHaveBeenCalledWith(EVENTS.syncFailed);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});

describe('the player', () => {
  it('starts in the light theme when the document has none', () => {
    // Arrange
    mount();

    // Act
    playerReady();

    // Assert
    expect(player.instance.setTheme).toHaveBeenLastCalledWith(THEMES.light);
  });

  it('starts in the dark theme when the document is dark', () => {
    // Arrange
    document.documentElement.dataset.theme = 'dark';
    mount();

    // Act
    playerReady();

    // Assert
    expect(player.instance.setTheme).toHaveBeenLastCalledWith(THEMES.dark);
  });

  it('catches up with a thread opened before it finished loading', () => {
    // Arrange
    mount({ 'v1.3.0': 'loading' });

    // Act
    playerReady();

    // Assert
    expect(player.instance.stateMachineOverrideState).toHaveBeenCalledWith(
      's-syncing',
      true,
    );
  });

  it('starts from idle without being told to', () => {
    // Arrange
    mount();

    // Act
    playerReady();

    // Assert
    expect(player.instance.stateMachineOverrideState).not.toHaveBeenCalled();
  });

  it('is told nothing once it has been torn down', () => {
    // Arrange
    mount();
    playerReady();
    act(() => player.onTeardown?.());

    // Act
    act(() => giscus.events?.onStarted('v1.3.0'));

    // Assert
    expect(player.instance.stateMachineFireEvent).not.toHaveBeenCalled();
  });

  it('re-themes itself and every open thread when the theme flips', async () => {
    // Arrange
    mount();
    playerReady();
    vi.mocked(postGiscusTheme).mockClear();

    // Act
    await act(async () => {
      document.documentElement.dataset.theme = 'dark';
      await Promise.resolve();
    });

    // Assert
    expect(player.instance.setTheme).toHaveBeenLastCalledWith(THEMES.dark);
    expect(postGiscusTheme).toHaveBeenCalledTimes(TAGS.length);
    expect(vi.mocked(postGiscusTheme).mock.calls.every(([, dark]) => dark)).toBe(true);
  });
});

describe('hover and focus', () => {
  it('drive the same two inputs, so the pointer and the keyboard look alike', () => {
    // Arrange
    mount();
    playerReady();

    // Act
    act(() => {
      button().dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
      button().dispatchEvent(
        new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }),
      );
      button().focus();
      button().blur();
    });

    // Assert
    expect(
      player.instance.stateMachineFireEvent.mock.calls.map(([event]) => event),
    ).toEqual([
      EVENTS.pointerEnter,
      EVENTS.pointerExit,
      EVENTS.pointerEnter,
      EVENTS.pointerExit,
    ]);
  });
});
