// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { WorkspaceScreen } from '@/components/WorkspaceScreen';
import type { Workspace } from '@/lib/measurement.ts';
import { workspaceView, type WorkspaceView } from '@/lib/workspace.ts';
import { sample } from './sample';

const { measurement } = sample();

// React warns on every act() unless the environment says it is a test one.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function view(change: (ws: Workspace) => Workspace = (ws) => ws): WorkspaceView {
  const m = {
    ...measurement,
    workspaces: measurement.workspaces.map((ws) =>
      ws.name === '@gate/ui' ? change(ws) : ws,
    ),
  };
  const v = workspaceView(m, 'ui');
  if (v === null) throw new Error('no @gate/ui in the sample');
  return v;
}

/** The page's title, and the files table's coverage, maintainability and CRAP pills. */
describe('WorkspaceScreen', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const firstRow = () =>
    [...host.querySelectorAll('.census-files tbody tr td')]
      .slice(3, 6)
      .map((td) => td.textContent);

  it('shows a file’s coverage, maintainability and CRAP', () => {
    // Arrange / Act
    act(() => root.render(createElement(WorkspaceScreen, { view: view() })));

    // Assert
    expect(firstRow()).toEqual(['96.9%', '71.3', '49.5']);
  });

  it('draws a dash, named for a reader, where the file has no figure', () => {
    // Arrange
    const bare = view((ws) => {
      const code = ws.dimensions.code;
      if (code.state !== 'measured') return ws;
      const files = code.files.map(({ crap: _crap, maintainability: _mi, ...f }) => f);
      return { ...ws, dimensions: { ...ws.dimensions, code: { ...code, files } } };
    });

    // Act
    act(() => root.render(createElement(WorkspaceScreen, { view: bare })));

    // Assert
    expect(firstRow()).toEqual(['96.9%', '—not measured', '—not measured']);
  });

  it('says a page’s app serves the children', () => {
    // Arrange
    const serving = { ...view(), core: false, servesChildren: true };

    // Act
    act(() => root.render(createElement(WorkspaceScreen, { view: serving })));

    // Assert
    expect(host.querySelector('h1')?.textContent).toBe(
      '@gate/ui packages serves children',
    );
  });

  it.each([
    { core: true, title: '@gate/ui packages core' },
    { core: false, title: '@gate/ui packages' },
  ])('titles the page “$title” when core is $core', ({ core, title }) => {
    // Arrange / Act
    act(() => root.render(createElement(WorkspaceScreen, { view: { ...view(), core } })));

    // Assert
    expect(host.querySelector('.census-workspace__title')?.textContent).toBe(title);
  });

  /** `@gate/ui` with components its repository leaves without a story on purpose. */
  const exempting = (...noStory: { component: string; reason?: string }[]) =>
    view((ws) => {
      const visual = ws.dimensions.visual;
      if (visual.state !== 'measured') throw new Error('@gate/ui has no Visual');
      return { ...ws, dimensions: { ...ws.dimensions, visual: { ...visual, noStory } } };
    });
  const gapsToggle = () =>
    host.querySelector<HTMLButtonElement>('.census-gaps .census-accepted__toggle');
  const gapsPanel = () =>
    host.querySelector<HTMLElement>('.census-gaps .census-accepted');

  it('draws no archive button beside the gaps when no component is exempt', () => {
    // Arrange & Act
    act(() => root.render(createElement(WorkspaceScreen, { view: view() })));

    // Assert
    expect([gapsToggle(), gapsPanel()]).toEqual([null, null]);
  });

  it('keeps the exempt components out of the count, behind a button that says how many', () => {
    // Arrange
    const count = view().gaps.count;

    // Act
    const exempt = exempting({ component: 'Beacon', reason: 'Draws nothing.' });
    act(() => root.render(createElement(WorkspaceScreen, { view: exempt })));

    // Assert
    expect(exempt.gaps.count).toBe(count);
    expect(gapsToggle()?.getAttribute('aria-label')).toBe('1 allowed exception');
    expect(gapsToggle()?.getAttribute('aria-controls')).toBe(gapsPanel()?.id);
    expect(gapsPanel()?.hidden).toBe(true);
  });

  it('shows each exempt component with why once pressed, or that no reason was given', () => {
    // Arrange
    const exempt = exempting(
      { component: 'Beacon', reason: 'Draws nothing.' },
      { component: 'Bare' },
    );
    act(() => root.render(createElement(WorkspaceScreen, { view: exempt })));

    // Act
    act(() => gapsToggle()?.click());

    // Assert
    expect(gapsToggle()?.getAttribute('aria-expanded')).toBe('true');
    expect(gapsPanel()?.hidden).toBe(false);
    expect([...gapsPanel()!.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      'BeaconDraws nothing.',
      'BareNo reason given in census.config.json.',
    ]);
  });
});
