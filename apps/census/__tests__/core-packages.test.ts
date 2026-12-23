import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { CORE_PACKAGES, isCore } from '@/lib/core-packages.ts';
import { frameAt } from '@/lib/frame.ts';
import { homeView } from '@/lib/home.ts';
import { workspaceView } from '@/lib/workspace.ts';
import { sample, SAMPLE_DAY } from './sample';

const UI = { path: 'packages/ui' };

describe('isCore', () => {
  it.each(['climaa/acceptance-gate', 'climaa/a-child'])('holds in %s', (repo) => {
    // Arrange & Act
    const core = isCore({ repo }, UI);

    // Assert
    expect(core).toBe(true);
  });

  it('is false for a package the children keep no copy of', () => {
    // Arrange & Act
    const core = isCore({ repo: 'climaa/acceptance-gate' }, { path: 'packages/links' });

    // Assert
    expect(core).toBe(false);
  });

  it('is false in another owner’s repository, whatever its paths', () => {
    // Arrange & Act
    const core = isCore({ repo: 'someone/else' }, UI);

    // Assert
    expect(core).toBe(false);
  });

  it('is false in an audited repository, the same owner’s included', () => {
    // Arrange
    const audit = { repo: null, commit: 'a'.repeat(40), missing: [] };

    // Act
    const core = isCore({ repo: 'climaa/audited', audit }, UI);

    // Assert
    expect(core).toBe(false);
  });

  // A package moved or renamed would leave the sidebar's group without a word.
  it.each(CORE_PACKAGES)('lists %s, which is in this repository', (workspace) => {
    // Arrange
    const manifest = path.resolve(
      import.meta.dirname,
      '../../..',
      workspace,
      'package.json',
    );

    // Act
    const { name } = JSON.parse(readFileSync(manifest, 'utf8'));

    // Assert
    expect(name).toMatch(/^@gate\//);
  });
});

describe('the views', () => {
  it('marks the core packages in the sidebar, on a category’s page too', () => {
    // Arrange
    const view = homeView(sample(), SAMPLE_DAY);
    const filter = { dimension: null, category: 'packages' } as const;

    // Act
    const { workspaces } = frameAt(view, filter, '/category/packages');

    // Assert
    const names = (core: boolean) =>
      workspaces.filter((ws) => ws.core === core).map((ws) => ws.name);
    expect(names(true).sort()).toEqual([
      '@gate/logger',
      '@gate/tsconfig',
      '@gate/ui',
      '@gate/visual-diff',
    ]);
    expect(names(false)).toContain('@gate/links');
  });

  it.each([
    { slug: 'ui', core: true },
    { slug: 'links', core: false },
  ])('says whether /$slug is core: $core', ({ slug, core }) => {
    // Arrange
    const { measurement } = sample();

    // Act
    const view = workspaceView(measurement, slug);

    // Assert
    expect(view?.core).toBe(core);
  });
});
