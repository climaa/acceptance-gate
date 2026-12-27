import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { PSEUDO_WORKSPACES } from '@/lib/assemble.ts';
import {
  acceptanceLeftToParent,
  CORE_FOLDERS,
  CORE_PACKAGES,
  isCore,
  leftToParent,
  lockedRows,
  PARENT_APPS,
  servesChildren,
} from '@/lib/core-packages.ts';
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

const CHILD = 'climaa/a-child';
const at = (...paths: string[]) => paths.map((p) => ({ path: p }));

describe('leftToParent', () => {
  it('leaves a child its own workspaces, and the parent its copies', () => {
    // Arrange
    const workspaces = at('packages/logger', 'packages/scoring', 'packages/visual-diff');

    // Act
    const left = leftToParent(CHILD, workspaces);

    // Assert
    expect(left).toEqual(at('packages/logger', 'packages/visual-diff'));
  });

  // Its own components are still in the copy, so their gaps would vanish unresolved.
  it('keeps packages/ui measured until packages/ui-extend exists', () => {
    // Arrange
    const together = at('packages/ui');
    const apart = at('packages/ui', 'packages/ui-extend');

    // Act
    const left = [together, apart].map((workspaces) => leftToParent(CHILD, workspaces));

    // Assert
    expect(left).toEqual([[], at('packages/ui')]);
  });

  // Its own scripts are still among the copied ones, so they would go unmeasured.
  it('keeps the core folders measured until tools/ exists', () => {
    // Arrange
    const together = at('scripts', '.sandcastle');
    const apart = at('scripts', 'tools', '.sandcastle');

    // Act
    const left = [together, apart].map((workspaces) => leftToParent(CHILD, workspaces));

    // Assert
    expect(left).toEqual([[], at('scripts', '.sandcastle')]);
  });

  // A folder renamed here would leave every child measuring its copy without a word.
  it.each(CORE_FOLDERS)('names %s, which this repository measures', (folder) => {
    // Arrange & Act
    const measured = PSEUDO_WORKSPACES.map((ws): string => ws.path);

    // Assert
    expect(measured).toContain(folder);
  });

  it.each(['climaa/acceptance-gate', 'someone/else'])(
    'leaves nothing out of %s',
    (repo) => {
      // Arrange
      const workspaces = at('packages/logger', 'scripts', 'tools');

      // Act
      const left = leftToParent(repo, workspaces);

      // Assert
      expect(left).toEqual([]);
    },
  );
});

describe('acceptanceLeftToParent', () => {
  const kit = { name: '@child/storybook-kit', path: 'packages/storybook-kit' };
  const storybook = (...dependencies: string[]) => ({
    path: 'apps/storybook',
    dependencies,
  });

  it('leaves a child’s Storybook built on the kit to the parent’s scenario', () => {
    // Arrange & Act
    const left = acceptanceLeftToParent(
      { repo: CHILD },
      storybook('@child/storybook-kit'),
      [kit],
    );

    // Assert
    expect(left).toEqual(['apps/storybook']);
  });

  it('leaves nothing when the child’s Storybook does not depend on the kit', () => {
    // Arrange & Act
    const left = acceptanceLeftToParent({ repo: CHILD }, storybook('react'), [kit]);

    // Assert
    expect(left).toEqual([]);
  });

  // Each child has its own scope: the name is the one the run left out.
  it('compares the dependency by the left-out kit’s name, not by a scope', () => {
    // Arrange & Act
    const left = acceptanceLeftToParent(
      { repo: CHILD },
      storybook('@gate/storybook-kit'),
      [kit],
    );

    // Assert
    expect(left).toEqual([]);
  });

  it('leaves nothing when the run measured the kit itself', () => {
    // Arrange & Act
    const left = acceptanceLeftToParent(
      { repo: CHILD },
      storybook('@child/storybook-kit'),
      [],
    );

    // Assert
    expect(left).toEqual([]);
  });

  it('leaves nothing when the checkout has no Storybook', () => {
    // Arrange & Act
    const left = acceptanceLeftToParent({ repo: CHILD }, null, [kit]);

    // Assert
    expect(left).toEqual([]);
  });

  it('leaves nothing in this repository, another owner’s and an audit', () => {
    // Arrange
    const audit = { repo: null, commit: 'a'.repeat(40), missing: [] };
    const app = storybook('@child/storybook-kit');

    // Act
    const left = [
      acceptanceLeftToParent({ repo: 'climaa/acceptance-gate' }, app, [kit]),
      acceptanceLeftToParent({ repo: 'someone/else' }, app, [kit]),
      acceptanceLeftToParent({ repo: CHILD, audit }, app, [kit]),
    ];

    // Assert
    expect(left).toEqual([[], [], []]);
  });
});

describe('lockedRows', () => {
  const leftOut = [{ name: '@child/logger', path: 'packages/logger' }];

  it('lists what a child left out, then the parent’s apps', () => {
    // Arrange & Act
    const rows = lockedRows({ repo: CHILD, leftOut });

    // Assert
    expect(rows).toEqual([
      { name: '@child/logger', category: 'packages' },
      { name: '@gate/census', category: 'apps' },
      { name: '@gate/visual-diff-ui', category: 'apps' },
    ]);
  });

  it('is empty in this repository, another owner’s and an audited one', () => {
    // Arrange
    const audit = { repo: null, commit: 'a'.repeat(40), missing: [] };

    // Act
    const rows = [
      lockedRows({ repo: 'climaa/acceptance-gate' }),
      lockedRows({ repo: 'someone/else' }),
      lockedRows({ repo: CHILD, audit }),
    ];

    // Assert
    expect(rows).toEqual([[], [], []]);
  });

  // A renamed app would leave every child a row naming nothing.
  it.each(PARENT_APPS)('names $path as its manifest does', ({ name, path: app }) => {
    // Arrange
    const manifest = path.resolve(import.meta.dirname, '../../..', app, 'package.json');

    // Act
    const read = JSON.parse(readFileSync(manifest, 'utf8'));

    // Assert
    expect(read.name).toBe(name);
  });
});

describe('servesChildren', () => {
  it.each([
    { repo: 'climaa/acceptance-gate', app: 'apps/visual-diff-ui', serves: true },
    { repo: 'climaa/acceptance-gate', app: 'apps/blog', serves: false },
    { repo: CHILD, app: 'apps/visual-diff-ui', serves: false },
  ])('is $serves for $app in $repo', ({ repo, app, serves }) => {
    // Arrange & Act
    const said = servesChildren({ repo }, { path: app });

    // Assert
    expect(said).toBe(serves);
  });
});

describe('the views', () => {
  const child = () => {
    const committed = sample();
    const measurement = {
      ...committed.measurement,
      repo: CHILD,
      leftOut: [{ name: '@child/logger', path: 'packages/logger' }],
    };
    return homeView({ ...committed, measurement }, SAMPLE_DAY);
  };

  it.each([
    {
      at: '/',
      category: null,
      locked: ['@child/logger', '@gate/census', '@gate/visual-diff-ui'],
    },
    {
      at: '/ui',
      category: null,
      locked: ['@child/logger', '@gate/census', '@gate/visual-diff-ui'],
    },
    { at: '/category/packages', category: 'packages', locked: ['@child/logger'] },
    { at: '/category/scripts', category: 'scripts', locked: [] },
  ] as const)(
    'locks $locked in a child’s sidebar at $at',
    ({ at: address, category, locked }) => {
      // Arrange
      const view = child();

      // Act
      const frame = frameAt(view, { dimension: null, category }, address);

      // Assert
      expect(frame.locked).toEqual(locked);
    },
  );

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
