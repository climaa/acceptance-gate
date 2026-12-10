// @vitest-environment jsdom
import { act, createElement, type ComponentProps, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DotLottie, DotLottieReact } from '@lottiefiles/dotlottie-react';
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

/** The props the box passes the player, typed from the package so they cannot drift. */
type PlayerProps = Pick<
  ComponentProps<typeof DotLottieReact>,
  'src' | 'autoplay' | 'dotLottieRefCallback' | 'style' | 'aria-hidden'
>;

const dynamicCall = vi.hoisted(() => ({
  loader: null as (() => Promise<unknown>) | null,
  options: null as { ssr: boolean; loading: () => unknown } | null,
  /** The props the player was last rendered with, while it is mounted. */
  props: null as PlayerProps | null,
}));

vi.mock('next/dynamic', async () => {
  const { createElement: h, useEffect, useRef } = await import('react');
  return {
    default: (
      loader: () => Promise<unknown>,
      options: { ssr: boolean; loading: () => unknown },
    ) => {
      dynamicCall.loader = loader;
      dynamicCall.options = options;
      return function FakePlayer(props: PlayerProps) {
        dynamicCall.props = props;
        // The real player reads its callback through a ref and, when its canvas
        // detaches, calls it with `null`. That call is the only thing that
        // brings the still back when the player unmounts, so the stand-in
        // makes it too.
        const latest = useRef(props);
        useEffect(() => {
          latest.current = props;
        });
        useEffect(
          () => () => {
            latest.current.dotLottieRefCallback?.(null);
          },
          [],
        );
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
    // A real observer never calls back once disconnected.
    if (this.disconnected)
      throw new Error('report on a disconnected IntersectionObserver');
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
    /** Fires the `load` listener; throws if the box never registered one. */
    load: () => {
      const listener = onLoad;
      if (!listener)
        throw new Error('no load listener: the instance was never handed over');
      act(() => listener());
    },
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
      createElement(LottieBlock, {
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

/**
 * The observer the box built. Throws rather than returning null, so a helper
 * called before its precondition holds fails the test instead of doing nothing.
 */
function observer(): FakeIntersectionObserver {
  const current = FakeIntersectionObserver.current;
  if (!current) throw new Error('no IntersectionObserver: the box is not watching');
  return current;
}

/** The props of the mounted player; throws if the player is not mounted. */
function mountedPlayer(): PlayerProps {
  const props = dynamicCall.props;
  if (!props || !playerElement()) throw new Error('the player is not mounted');
  return props;
}

/** The box scrolling within reach of the viewport. */
function comeNear(): void {
  const current = observer();
  act(() => current.report(true));
}

/**
 * The common start of every instance case: the box mounted with these props,
 * near the viewport with motion allowed, and the player handing over an
 * instance whose machine answers as given. Returns that instance, not yet loaded.
 */
function handedOver(
  props: Partial<LottieBlockProps> = {},
  answers?: Parameters<typeof fakeInstance>[0],
): ReturnType<typeof fakeInstance> {
  mount(props);
  comeNear();
  const player = fakeInstance(answers);
  handOver(player.dotLottie);
  return player;
}

/** The player handing over its instance, or taking it back with `null`. */
function handOver(dotLottie: DotLottie | null): void {
  const callback = mountedPlayer().dotLottieRefCallback;
  if (!callback) throw new Error('the player was given no dotLottieRefCallback');
  act(() => callback(dotLottie));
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
    // Arrange: the defaults; nothing has reported the box near yet.

    // Act
    mount();

    // Assert
    expect(host.querySelector('[data-testid="still"]')).not.toBeNull();
    expect(stillWrapper().hidden).toBe(false);
    expect(box().dataset.lottieDrawn).toBe('false');
    expect(playerElement()).toBeNull();
  });
});

describe('when the player mounts', () => {
  it('watches the box with a 200px margin and stays the still until it is near', () => {
    // Arrange: the defaults; nothing has reported the box near yet.

    // Act
    mount();

    // Assert
    expect(FakeIntersectionObserver.current?.observed).toEqual([box()]);
    expect(FakeIntersectionObserver.current?.options?.rootMargin).toBe('200px');
    expect(playerElement()).toBeNull();
  });

  it('ignores a report in which nothing intersects', () => {
    // Arrange
    mount();

    const current = observer();

    // Act
    act(() => current.report(false, false));

    // Assert
    expect(playerElement()).toBeNull();
  });

  it('mounts the player when any one entry in a report intersects', () => {
    // Arrange
    mount();
    const current = observer();

    // Act
    act(() => current.report(false, true));

    // Assert
    expect(playerElement()).not.toBeNull();
  });

  it('mounts the player inert and paused once the box is near and motion is allowed', () => {
    // Arrange
    mount({ src: '/lottie/changelog-sync.lottie' });

    // Act
    comeNear();

    // Assert
    expect(mountedPlayer()).toMatchObject({
      src: '/lottie/changelog-sync.lottie',
      autoplay: false,
      style: { pointerEvents: 'none' },
      'aria-hidden': 'true',
    });
    // DotLottieReact applies `style` only when it is given no `className`: one
    // added here would silently drop `pointerEvents: 'none'` and hand clicks
    // back to the file's own interactions.
    expect(mountedPlayer()).not.toHaveProperty('className');
  });

  it('latches near: the observer is let go and none is built again', () => {
    // Arrange
    mount();
    const first = observer();
    comeNear();

    // Act
    mount({ size: 96 });

    // Assert
    expect(first.disconnected).toBe(true);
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

  it('drops the player when the reader turns reduced motion on, without a reload', () => {
    // Arrange
    mount();
    comeNear();
    mountedPlayer();

    // Act
    act(() => motionQuery.flip(true));

    // Assert
    expect(playerElement()).toBeNull();
  });

  it('shows the still again when reduced motion is turned on after the animation drew', () => {
    // Arrange
    const onTeardown = vi.fn();
    const player = handedOver({ onTeardown });
    player.load();

    // Act
    act(() => motionQuery.flip(true));

    // Assert
    expect(playerElement()).toBeNull();
    expect(stillWrapper().hidden).toBe(false);
    expect(box().dataset.lottieDrawn).toBe('false');
    expect(onTeardown).toHaveBeenCalledTimes(1);
  });

  it('mounts the player when the reader turns reduced motion off, without a reload', () => {
    // Arrange
    motionQuery = new FakeMotionQuery(true);
    mount();
    comeNear();

    // Act
    act(() => motionQuery.flip(false));

    // Assert
    expect(playerElement()).not.toBeNull();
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
    const player = handedOver({ onReady });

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
    const player = handedOver({ onReady, stateMachineId: 'sync' });

    // Act
    player.load();

    // Assert
    // NaN for a spy never called, so every comparison below fails on it.
    const calledAt = (spy: { mock: { invocationCallOrder: number[] } }) =>
      spy.mock.invocationCallOrder[0] ?? Number.NaN;
    const loadedAt = calledAt(player.instance.stateMachineLoad);
    const startedAt = calledAt(player.instance.stateMachineStart);
    const readyAt = calledAt(onReady);
    expect(player.instance.stateMachineLoad).toHaveBeenCalledWith('sync');
    expect(loadedAt).toBeLessThan(startedAt);
    expect(startedAt).toBeLessThan(readyAt);
    expect(onReady).toHaveBeenCalledWith(player.dotLottie);
    expect(stillWrapper().hidden).toBe(true);
  });

  it('keeps the still and hands nothing over when the machine fails to load', () => {
    // Arrange
    const onReady = vi.fn();
    const player = handedOver({ onReady, stateMachineId: 'sync' }, { loads: false });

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
    const player = handedOver({ onReady, stateMachineId: 'sync' }, { starts: false });

    // Act
    player.load();

    // Assert
    expect(onReady).not.toHaveBeenCalled();
    expect(box().dataset.lottieDrawn).toBe('false');
  });

  it('hands the instance to the latest onReady, not the one it arrived under', () => {
    // Arrange
    const first = vi.fn();
    const latest = vi.fn();
    const player = handedOver({ onReady: first });
    mount({ onReady: latest });

    // Act
    player.load();

    // Assert
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledWith(player.dotLottie);
  });

  it('tells the latest onTeardown, not the one the instance arrived under', () => {
    // Arrange
    const first = vi.fn();
    const latest = vi.fn();
    handedOver({ onTeardown: first });
    mount({ onTeardown: latest });

    // Act
    handOver(null);

    // Assert
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
  });

  it('shows the still again and tells the caller when the instance goes away', () => {
    // Arrange
    const onTeardown = vi.fn();
    const player = handedOver({ onTeardown });
    player.load();

    // Act
    handOver(null);

    // Assert
    expect(onTeardown).toHaveBeenCalledTimes(1);
    expect(stillWrapper().hidden).toBe(false);
    expect(box().dataset.lottieDrawn).toBe('false');
  });

  it('hides the still on load for a caller that passed no onReady', () => {
    // Arrange
    const player = handedOver();

    // Act
    player.load();

    // Assert
    expect(box().dataset.lottieDrawn).toBe('true');
    expect(stillWrapper().hidden).toBe(true);
  });

  it('shows the still again on teardown for a caller that passed no onTeardown', () => {
    // Arrange
    const player = handedOver();
    player.load();

    // Act
    handOver(null);

    // Assert
    expect(box().dataset.lottieDrawn).toBe('false');
    expect(stillWrapper().hidden).toBe(false);
  });
});
