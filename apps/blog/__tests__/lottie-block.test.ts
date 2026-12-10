// @vitest-environment jsdom
import { act, createElement, type ComponentType, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DotLottie } from '@lottiefiles/dotlottie-react';
import { LottieBlock, type LottieBlockProps } from '../components/LottieBlock';

/**
 * The generic dotLottie box: when the player is allowed to mount, when the still
 * gives way to it, and what the caller is handed as the instance comes and goes.
 *
 * Mounted for real, under jsdom, because every claim here is an effect, an
 * observer callback or a player event — none of which a server render runs.
 * `changelog-sync-button.test.ts` replaces this component wholesale; this file
 * is where its own behaviour is pinned.
 *
 * Three seams are replaced, each with the reason it cannot run here:
 *
 * - `next/dynamic`: the real player is a wasm canvas. The stand-in records the
 *   loader and options it was given and returns a component that renders a
 *   marker and keeps its latest props, so a test can call
 *   `dotLottieRefCallback` the way the player would.
 * - `@lottiefiles/dotlottie-react`: only so the recorded loader can be resolved
 *   without pulling the renderer in.
 * - `IntersectionObserver` and `matchMedia`: jsdom has neither.
 */

// React's `act` refuses to flush effects unless the environment declares itself.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface PlayerProps {
  src: string;
  autoplay: boolean;
  dotLottieRefCallback: (dotLottie: DotLottie | null) => void;
  style: { pointerEvents: string };
  'aria-hidden': string;
}

const dynamicCall = vi.hoisted(() => ({
  loader: null as (() => Promise<unknown>) | null,
  options: null as { ssr: boolean; loading: () => unknown } | null,
  /** The props the player was last rendered with, while it is mounted. */
  props: null as PlayerProps | null,
}));

vi.mock('next/dynamic', async () => {
  const { createElement: h } = await import('react');
  return {
    default: (
      loader: () => Promise<unknown>,
      options: { ssr: boolean; loading: () => unknown },
    ) => {
      dynamicCall.loader = loader;
      dynamicCall.options = options;
      return function FakePlayer(props: PlayerProps) {
        dynamicCall.props = props;
        return h('canvas', { 'data-testid': 'player' });
      };
    },
  };
});

const realPlayer = vi.hoisted(
  () =>
    function DotLottieReact() {
      return null;
    },
);

vi.mock('@lottiefiles/dotlottie-react', () => ({ DotLottieReact: realPlayer }));

/** The observer the box creates, with a way to say whether it is near. */
class FakeIntersectionObserver {
  static current: FakeIntersectionObserver | null = null;
  /** How many the box has built since the test began. */
  static built = 0;
  readonly observed: Element[] = [];
  disconnected = false;

  constructor(
    private readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {
    FakeIntersectionObserver.current = this;
    FakeIntersectionObserver.built += 1;
  }

  observe(target: Element): void {
    this.observed.push(target);
  }

  disconnect(): void {
    this.disconnected = true;
  }

  report(...isIntersecting: boolean[]): void {
    const entries = isIntersecting.map((value) => ({ isIntersecting: value }));
    this.callback(entries as IntersectionObserverEntry[], this as never);
  }
}

/** A `(prefers-reduced-motion: reduce)` query whose answer a test can flip. */
class FakeMotionQuery {
  readonly listeners = new Set<() => void>();
  constructor(public matches: boolean) {}

  addEventListener(_type: 'change', listener: () => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: 'change', listener: () => void): void {
    this.listeners.delete(listener);
  }

  flip(matches: boolean): void {
    this.matches = matches;
    for (const listener of this.listeners) listener();
  }
}

/** A loaded player: the `load` listener it was given, and a machine's two answers. */
function fakeInstance({ loads = true, starts = true } = {}) {
  let onLoad: (() => void) | null = null;
  const instance = {
    addEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === 'load') onLoad = listener;
    }),
    stateMachineLoad: vi.fn(() => loads),
    stateMachineStart: vi.fn(() => starts),
  };
  return {
    instance,
    dotLottie: instance as unknown as DotLottie,
    load: () => act(() => onLoad?.()),
  };
}

const STILL: ReactNode = createElement('svg', { 'data-testid': 'still' });

let motionQuery: FakeMotionQuery;
let root: Root | null = null;
let host: HTMLDivElement;

/** Renders (or re-renders) the box with these props over the defaults. */
function mount(props: Partial<LottieBlockProps> = {}): void {
  if (!root) {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  }
  const current = root;
  act(() => {
    current.render(
      createElement(LottieBlock as ComponentType<LottieBlockProps>, {
        src: '/lottie/sample.lottie',
        still: STILL,
        size: 48,
        ...props,
      }),
    );
  });
}

function unmount(): void {
  if (!root) return;
  const current = root;
  act(() => current.unmount());
  root = null;
}

function box(): HTMLDivElement {
  return host.firstElementChild as HTMLDivElement;
}

function stillWrapper(): HTMLDivElement {
  return host.querySelector('.lottie-block__still') as HTMLDivElement;
}

function playerElement(): Element | null {
  return host.querySelector('[data-testid="player"]');
}

/** The box scrolling within reach of the viewport. */
function comeNear(): void {
  act(() => FakeIntersectionObserver.current?.report(true));
}

/** The player handing over its instance, or taking it back with `null`. */
function handOver(dotLottie: DotLottie | null): void {
  act(() => dynamicCall.props?.dotLottieRefCallback(dotLottie));
}

beforeEach(() => {
  motionQuery = new FakeMotionQuery(false);
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => motionQuery),
  );
});

afterEach(() => {
  unmount();
  document.body.innerHTML = '';
  dynamicCall.props = null;
  FakeIntersectionObserver.current = null;
  FakeIntersectionObserver.built = 0;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('how the player is split out', () => {
  it('asks for no server render and no placeholder over the still', () => {
    // Arrange
    const options = dynamicCall.options;

    // Act
    const placeholder = options?.loading();

    // Assert
    expect(options?.ssr).toBe(false);
    expect(placeholder).toBeNull();
  });

  it('loads the DotLottieReact export of the player package', async () => {
    // Arrange
    const loader = dynamicCall.loader;

    // Act
    const loaded = await loader?.();

    // Assert
    expect(loaded).toBe(realPlayer);
  });
});

describe('the box', () => {
  it('occupies a fixed square and carries the caller’s class', () => {
    // Arrange
    const props = { size: 64, className: 'changelog-icon' };

    // Act
    mount(props);

    // Assert
    expect(box().style.width).toBe('64px');
    expect(box().style.height).toBe('64px');
    expect(box().className).toBe('changelog-icon');
  });

  it('shows the still and reports nothing drawn before the player is asked for', () => {
    // Arrange
    const props = {};

    // Act
    mount(props);

    // Assert
    expect(host.querySelector('[data-testid="still"]')).not.toBeNull();
    expect(stillWrapper().hidden).toBe(false);
    expect(box().dataset.lottieDrawn).toBe('false');
    expect(playerElement()).toBeNull();
  });
});

describe('when the player mounts', () => {
  it('watches the box with a 200px margin and stays the still until it is near', () => {
    // Arrange
    const props = {};

    // Act
    mount(props);

    // Assert
    expect(FakeIntersectionObserver.current?.observed).toEqual([box()]);
    expect(FakeIntersectionObserver.current?.options?.rootMargin).toBe('200px');
    expect(playerElement()).toBeNull();
  });

  it('ignores a report in which nothing intersects', () => {
    // Arrange
    mount();

    // Act
    act(() => FakeIntersectionObserver.current?.report(false, false));

    // Assert
    expect(playerElement()).toBeNull();
  });

  it('mounts the player inert and paused once the box is near and motion is allowed', () => {
    // Arrange
    mount({ src: '/lottie/changelog-sync.lottie' });

    // Act
    comeNear();

    // Assert
    expect(playerElement()).not.toBeNull();
    expect(dynamicCall.props?.src).toBe('/lottie/changelog-sync.lottie');
    expect(dynamicCall.props?.autoplay).toBe(false);
    expect(dynamicCall.props?.style).toEqual({ pointerEvents: 'none' });
    expect(dynamicCall.props?.['aria-hidden']).toBe('true');
  });

  it('latches near: the observer is let go and none is built again', () => {
    // Arrange
    mount();
    const first = FakeIntersectionObserver.current;

    // Act
    comeNear();
    mount({ size: 96 });

    // Assert
    expect(first?.disconnected).toBe(true);
    expect(FakeIntersectionObserver.built).toBe(1);
    expect(playerElement()).not.toBeNull();
  });

  it('never mounts the player for a reader who asked for reduced motion', () => {
    // Arrange
    motionQuery = new FakeMotionQuery(true);
    mount();

    // Act
    comeNear();

    // Assert
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    expect(playerElement()).toBeNull();
    expect(stillWrapper().hidden).toBe(false);
  });

  it('follows the motion preference live, without a reload', () => {
    // Arrange
    mount();
    comeNear();

    // Act
    act(() => motionQuery.flip(true));

    // Assert
    expect(playerElement()).toBeNull();
  });

  it('stops listening to the preference and the viewport when the box goes away', () => {
    // Arrange
    mount();
    const observer = FakeIntersectionObserver.current;

    // Act
    unmount();

    // Assert
    expect(motionQuery.listeners.size).toBe(0);
    expect(observer?.disconnected).toBe(true);
  });
});

describe('what the caller is handed', () => {
  it('hides the still and hands over the instance once a file with no machine loads', () => {
    // Arrange
    const onReady = vi.fn();
    mount({ onReady });
    comeNear();
    const player = fakeInstance();
    handOver(player.dotLottie);

    // Act
    player.load();

    // Assert
    expect(stillWrapper().hidden).toBe(true);
    expect(box().dataset.lottieDrawn).toBe('true');
    expect(onReady).toHaveBeenCalledWith(player.dotLottie);
    expect(player.instance.stateMachineLoad).not.toHaveBeenCalled();
  });

  it('keeps the still until the instance has actually loaded', () => {
    // Arrange
    const onReady = vi.fn();
    mount({ onReady });
    comeNear();

    // Act
    handOver(fakeInstance().dotLottie);

    // Assert
    expect(stillWrapper().hidden).toBe(false);
    expect(onReady).not.toHaveBeenCalled();
  });

  it('loads and starts the named machine before handing the instance over', () => {
    // Arrange
    const onReady = vi.fn();
    mount({ onReady, stateMachineId: 'sync' });
    comeNear();
    const player = fakeInstance();
    handOver(player.dotLottie);

    // Act
    player.load();

    // Assert
    expect(player.instance.stateMachineLoad).toHaveBeenCalledWith('sync');
    expect(player.instance.stateMachineStart).toHaveBeenCalled();
    expect(onReady).toHaveBeenCalledWith(player.dotLottie);
    expect(stillWrapper().hidden).toBe(true);
  });

  it('keeps the still and hands nothing over when the machine fails to load', () => {
    // Arrange
    const onReady = vi.fn();
    mount({ onReady, stateMachineId: 'sync' });
    comeNear();
    const player = fakeInstance({ loads: false });
    handOver(player.dotLottie);

    // Act
    player.load();

    // Assert
    expect(player.instance.stateMachineStart).not.toHaveBeenCalled();
    expect(onReady).not.toHaveBeenCalled();
    expect(stillWrapper().hidden).toBe(false);
  });

  it('keeps the still and hands nothing over when the machine fails to start', () => {
    // Arrange
    const onReady = vi.fn();
    mount({ onReady, stateMachineId: 'sync' });
    comeNear();
    const player = fakeInstance({ starts: false });
    handOver(player.dotLottie);

    // Act
    player.load();

    // Assert
    expect(onReady).not.toHaveBeenCalled();
    expect(box().dataset.lottieDrawn).toBe('false');
  });

  it('reaches the latest callbacks, not the ones the instance arrived under', () => {
    // Arrange
    const first = vi.fn();
    const latest = vi.fn();
    mount({ onReady: first });
    comeNear();
    const player = fakeInstance();
    handOver(player.dotLottie);
    mount({ onReady: latest });

    // Act
    player.load();

    // Assert
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledWith(player.dotLottie);
  });

  it('shows the still again and tells the caller when the instance goes away', () => {
    // Arrange
    const onTeardown = vi.fn();
    mount({ onTeardown });
    comeNear();
    const player = fakeInstance();
    handOver(player.dotLottie);
    player.load();

    // Act
    handOver(null);

    // Assert
    expect(onTeardown).toHaveBeenCalledTimes(1);
    expect(stillWrapper().hidden).toBe(false);
    expect(box().dataset.lottieDrawn).toBe('false');
  });

  it('tolerates a caller that passed neither callback', () => {
    // Arrange
    mount();
    comeNear();
    const player = fakeInstance();
    handOver(player.dotLottie);

    // Act
    const run = () => {
      player.load();
      handOver(null);
    };

    // Assert
    expect(run).not.toThrow();
  });
});
