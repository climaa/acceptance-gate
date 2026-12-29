// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MermaidDiagram, type MermaidDiagramProps } from '../components/MermaidDiagram';

/**
 * The client half of a ```mermaid fence: when the highlighted code block gives
 * way to the SVG, what mermaid is told before it draws, what a parse error
 * leaves behind, and how a theme flip redraws. The server half — the code block
 * and no `<svg>` — is content.test.ts's.
 *
 * Mounted for real, under jsdom, because every claim here is an effect, a
 * promise or a MutationObserver callback, none of which a server render runs.
 * `mermaid` itself is replaced: its renderer measures text with layout APIs
 * jsdom does not have, and what is pinned here is what the component asks of
 * it, not how it lays a flowchart out.
 */

// React's `act` refuses to flush effects unless the environment declares itself.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mermaid = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn<(id: string, chart: string) => Promise<{ svg: string }>>(),
}));

vi.mock('mermaid', () => ({ default: mermaid }));

const CHART = 'flowchart LR\n  a --> b';
const FALLBACK = createElement('pre', { 'data-testid': 'fallback' }, CHART);

/** The light palette the tokens resolve to; a test may override any of them. */
const LIGHT_TOKENS = {
  '--color-bg': '#ffffff',
  '--color-bg-subtle': '#f5f5f5',
  '--color-border': '#dddddd',
  '--color-border-strong': '#888888',
  '--color-text': '#111111',
  '--color-accent': '#0055cc',
  '--font-sans': 'Inter, sans-serif',
};

function setTokens(tokens: Record<string, string>): void {
  for (const [name, value] of Object.entries(tokens))
    document.documentElement.style.setProperty(name, value);
}

/** A promise a test settles by hand, so it decides when mermaid answers. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Lets the dynamic import, the render promise and React's update all land. */
async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/**
 * The diagram with the fallback as its children. `createElement`'s typing wants
 * `children` in the props object and the lint rule wants it as the third
 * argument; the cast is what lets both hold.
 */
function element(chart: string) {
  return createElement(MermaidDiagram, { chart } as MermaidDiagramProps, FALLBACK);
}

let root: Root | null = null;
let host: HTMLDivElement;

function mount(chart = CHART): void {
  host = document.createElement('div');
  document.body.append(host);
  const current = createRoot(host);
  root = current;
  act(() => {
    current.render(element(chart));
  });
}

function rerender(chart: string): void {
  const current = root;
  if (!current) throw new Error('rerender before mount');
  act(() => {
    current.render(element(chart));
  });
}

function unmount(): void {
  if (!root) return;
  const current = root;
  act(() => current.unmount());
  root = null;
}

function diagram(): HTMLElement | null {
  return host.querySelector('.mermaid-diagram');
}

/** The options the component last handed `mermaid.initialize`. */
function lastInitialize(): Record<string, unknown> {
  return mermaid.initialize.mock.lastCall?.[0] as Record<string, unknown>;
}

beforeEach(() => {
  setTokens(LIGHT_TOKENS);
  mermaid.render.mockResolvedValue({ svg: '<svg data-testid="drawn"></svg>' });
});

afterEach(() => {
  unmount();
  host?.remove();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('style');
  vi.clearAllMocks();
});

describe('MermaidDiagram', () => {
  it('shows the highlighted fallback until mermaid answers', () => {
    // Arrange
    mermaid.render.mockReturnValue(deferred<{ svg: string }>().promise);

    // Act
    mount();

    // Assert
    expect(host.querySelector('[data-testid="fallback"]')).not.toBeNull();
    expect(diagram()).toBeNull();
  });

  it('replaces the fallback with the drawn SVG in a focusable, labelled image', async () => {
    // Arrange
    mount();

    // Act
    await settle();

    // Assert
    const drawn = diagram();
    expect(host.querySelector('[data-testid="fallback"]')).toBeNull();
    expect(drawn?.querySelector('[data-testid="drawn"]')).not.toBeNull();
    expect(drawn?.getAttribute('role')).toBe('img');
    expect(drawn?.getAttribute('aria-label')).toBe('Diagram');
    expect(drawn?.tabIndex).toBe(0);
  });

  it('hands mermaid the chart under an id with no colons in it', async () => {
    // Arrange
    mount();

    // Act
    await settle();

    // Assert
    const [id, chart] = mermaid.render.mock.calls[0] ?? [];
    expect(chart).toBe(CHART);
    expect(id).toMatch(/^mermaid-/);
    expect(id).not.toContain(':');
  });

  it('gives two diagrams on one page different ids', async () => {
    // Arrange
    mount('flowchart LR\n  a --> b');
    const first = root;
    const firstHost = host;
    mount('flowchart LR\n  c --> d');

    // Act
    await settle();

    // Assert
    const ids = mermaid.render.mock.calls.map(([id]) => id);
    expect(new Set(ids).size).toBe(2);
    act(() => first?.unmount());
    firstHost.remove();
  });

  it('initializes mermaid strict, on the base theme, at natural size', async () => {
    // Arrange
    mount();

    // Act
    await settle();

    // Assert
    expect(lastInitialize()).toMatchObject({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      fontFamily: 'Inter, sans-serif',
      flowchart: { useMaxWidth: false },
      sequence: { useMaxWidth: false },
    });
  });

  it('seeds the palette from the design tokens', async () => {
    // Arrange
    mount();

    // Act
    await settle();

    // Assert
    expect(lastInitialize().themeVariables).toEqual({
      background: '#ffffff',
      primaryColor: '#f5f5f5',
      mainBkg: '#f5f5f5',
      primaryBorderColor: '#dddddd',
      nodeBorder: '#dddddd',
      primaryTextColor: '#111111',
      nodeTextColor: '#111111',
      textColor: '#111111',
      lineColor: '#888888',
      clusterBkg: '#ffffff',
      clusterBorder: '#dddddd',
      edgeLabelBackground: '#ffffff',
      titleColor: '#0055cc',
      dropShadow: 'none',
    });
  });

  it('keeps the fallback and removes mermaid scratch nodes on a parse error', async () => {
    // Arrange
    mermaid.render.mockImplementation(async (id) => {
      // What mermaid strands in the DOM when a chart fails to parse.
      const scratch = document.createElement('div');
      scratch.id = `d${id}`;
      const error = document.createElement('svg');
      error.id = id;
      document.body.append(scratch, error);
      throw new Error('Parse error on line 2');
    });
    mount();

    // Act
    await settle();

    // Assert
    const [id] = mermaid.render.mock.calls[0] ?? [];
    expect(host.querySelector('[data-testid="fallback"]')).not.toBeNull();
    expect(document.getElementById(`${id}`)).toBeNull();
    expect(document.getElementById(`d${id}`)).toBeNull();
  });

  it('redraws with fresh tokens when data-theme is set', async () => {
    // Arrange
    mount();
    await settle();
    setTokens({ '--color-bg': '#000000', '--color-text': '#eeeeee' });
    mermaid.render.mockResolvedValue({ svg: '<svg data-testid="dark"></svg>' });

    // Act
    document.documentElement.setAttribute('data-theme', 'dark');
    await settle();

    // Assert
    expect(mermaid.render).toHaveBeenCalledTimes(2);
    expect(lastInitialize().themeVariables).toMatchObject({
      background: '#000000',
      textColor: '#eeeeee',
    });
    expect(diagram()?.querySelector('[data-testid="dark"]')).not.toBeNull();
  });

  it('redraws when data-theme is removed, light being its absence', async () => {
    // Arrange
    document.documentElement.setAttribute('data-theme', 'dark');
    mount();
    await settle();

    // Act
    document.documentElement.removeAttribute('data-theme');
    await settle();

    // Assert
    expect(mermaid.render).toHaveBeenCalledTimes(2);
  });

  it('ignores root attributes other than data-theme', async () => {
    // Arrange
    mount();
    await settle();

    // Act
    document.documentElement.setAttribute('lang', 'en');
    await settle();

    // Assert
    expect(mermaid.render).toHaveBeenCalledTimes(1);
    document.documentElement.removeAttribute('lang');
  });

  it('keeps the previous SVG when a redraw fails', async () => {
    // Arrange
    mount();
    await settle();
    mermaid.render.mockRejectedValue(new Error('Parse error'));

    // Act
    document.documentElement.setAttribute('data-theme', 'dark');
    await settle();

    // Assert
    expect(diagram()?.querySelector('[data-testid="drawn"]')).not.toBeNull();
  });

  it('drops a stale answer when the chart changes before it lands', async () => {
    // Arrange
    const stale = deferred<{ svg: string }>();
    mermaid.render
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce({ svg: '<svg data-testid="current"></svg>' });
    mount('flowchart LR\n  a --> b');
    rerender('flowchart LR\n  c --> d');
    await settle();

    // Act
    stale.resolve({ svg: '<svg data-testid="stale"></svg>' });
    await settle();

    // Assert
    expect(diagram()?.querySelector('[data-testid="current"]')).not.toBeNull();
    expect(diagram()?.querySelector('[data-testid="stale"]')).toBeNull();
  });

  it('stops watching the theme once unmounted', async () => {
    // Arrange
    mount();
    await settle();
    unmount();

    // Act
    document.documentElement.setAttribute('data-theme', 'dark');
    await settle();

    // Assert
    expect(mermaid.render).toHaveBeenCalledTimes(1);
  });
});
