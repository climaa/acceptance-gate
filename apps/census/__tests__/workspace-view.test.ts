import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadWorkspaceView } from '@/app/workspace-view.ts';
import { WorkspaceScreen } from '@/components/WorkspaceScreen';

/**
 * A workspace page's loader over the committed files in `process.cwd()`. Only
 * the address check is this file's business; the view's shape is
 * workspace.test.ts's. `'use cache'` is inert under vitest, so what the guard
 * saves — a cache entry per made-up URL — shows only in a Next build.
 */

const FIXTURES = path.resolve(import.meta.dirname, '..', 'fixtures');

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'census-workspace-view-'));
  vi.spyOn(process, 'cwd').mockReturnValue(dir);
  for (const file of ['measurement.json', 'history.json'])
    copyFileSync(path.join(FIXTURES, file), path.join(dir, file));
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('loadWorkspaceView', () => {
  it('is the view of a workspace the measurement lists', async () => {
    const view = await loadWorkspaceView('blog');

    expect(view?.name).toBe('@gate/blog');
  });

  it('renders a level-1 audit’s one workspace, at the root, from /root', async () => {
    for (const file of ['measurement.json', 'history.json'])
      copyFileSync(path.join(FIXTURES, 'level-1', file), path.join(dir, file));
    const view = await loadWorkspaceView('root');

    const html = renderToStaticMarkup(createElement(WorkspaceScreen, { view: view! }));

    expect(html).toContain('Level 1 runs no tests');
  });

  it('is null at an address no workspace lives at', async () => {
    const view = await loadWorkspaceView('nowhere');

    expect(view).toBeNull();
  });
});
