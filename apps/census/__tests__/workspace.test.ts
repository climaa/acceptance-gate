import { describe, expect, it } from 'vitest';

import { ALL, foldInventory, INCOMPLETE } from '@/lib/inventory.ts';
import type { InventoryItem, Measurement, Workspace } from '@/lib/measurement.ts';
import {
  workspaceHref,
  workspaceParams,
  workspaceSlug,
  workspaceView,
  type WorkspaceView,
} from '@/lib/workspace.ts';
import { workspaceLeaf } from '@/lib/workspace-address.ts';
import { sample } from './sample';

const BLOB =
  'https://github.com/climaa/acceptance-gate/blob/0514dc9a3f6e2b7c8d1e4f5a6b7c8d9e0f1a2b3c';

const { measurement } = sample();

function viewOf(slug: string, m: Measurement = measurement): WorkspaceView {
  const view = workspaceView(m, slug);
  if (view === null) throw new Error(`no workspace at /${slug}`);
  return view;
}

/** The sample with one workspace replaced, everything else as committed. */
function withWorkspace(name: string, change: (ws: Workspace) => Workspace): Measurement {
  return {
    ...measurement,
    workspaces: measurement.workspaces.map((ws) => (ws.name === name ? change(ws) : ws)),
  };
}

/** The sample with one workspace's inventory items changed, everything else as committed. */
function withInventory(
  name: string,
  change: (item: InventoryItem, index: number) => InventoryItem,
): Measurement {
  return withWorkspace(name, (ws) => {
    const visual = ws.dimensions.visual;
    if (visual.state !== 'measured') throw new Error(`${name} has no inventory`);
    const inventory = visual.inventory?.map(change);
    return { ...ws, dimensions: { ...ws.dimensions, visual: { ...visual, inventory } } };
  });
}

describe('workspaceLeaf', () => {
  it("is the last segment of the workspace's path", () => {
    // Act
    const leaf = workspaceLeaf({ path: 'packages/visual-diff' });

    // Assert
    expect(leaf).toBe('visual-diff');
  });

  it('drops the leading dot of a hidden directory', () => {
    // Act
    const leaf = workspaceLeaf({ path: '.sandcastle' });

    // Assert
    expect(leaf).toBe('sandcastle');
  });

  it('is root for the single package a repository is at its own root', () => {
    // Act
    const leaf = workspaceLeaf({ path: '.' });

    // Assert
    expect(leaf).toBe('root');
  });
});

describe('workspaceSlug', () => {
  it('is the leaf when no other workspace shares it', () => {
    // Arrange
    const ws = { path: 'packages/visual-diff' };

    // Act
    const slug = workspaceSlug(measurement, ws);

    // Assert
    expect(slug).toBe('visual-diff');
  });

  it('is the whole path when another workspace shares the leaf', () => {
    // Arrange
    // Regression: trucutru's apps/dictation and packages/dictation both took /dictation,
    // and the throw took every workspace page down with it.
    const twin = withWorkspace('@gate/links', (ws) => ({ ...ws, path: 'apps/ui' }));

    // Act
    const slugs = [
      workspaceSlug(twin, { path: 'packages/ui' }),
      workspaceSlug(twin, { path: 'apps/ui' }),
    ];

    // Assert
    expect(slugs).toEqual(['packages-ui', 'apps-ui']);
  });

  it('joins every segment of a nested path', () => {
    // Arrange
    const twin = withWorkspace('@gate/links', (ws) => ({
      ...ws,
      path: 'packages/variants/ui',
    }));

    // Act
    const slug = workspaceSlug(twin, { path: 'packages/variants/ui' });

    // Assert
    expect(slug).toBe('packages-variants-ui');
  });

  it('is root for a workspace at the repository root', () => {
    // Arrange
    const atRoot = withWorkspace('@gate/blog', (ws) => ({ ...ws, path: '.' }));

    // Act
    const slug = workspaceSlug(atRoot, { path: '.' });

    // Assert
    expect(slug).toBe('root');
  });

  it('refuses a workspace the measurement does not list', () => {
    // Act & Assert
    expect(() => workspaceSlug(measurement, { path: 'packages/nowhere' })).toThrow(
      'packages/nowhere',
    );
  });
});

describe('workspaceParams', () => {
  it("is one param per workspace and pseudo-workspace in the measurement, in the file's order", () => {
    // Act
    const params = workspaceParams(measurement);

    // Assert
    expect(params).toEqual(
      measurement.workspaces.map((ws) => ({ workspace: workspaceSlug(measurement, ws) })),
    );
    expect(params.map((p) => p.workspace)).toEqual([
      'ui',
      'links',
      'logger',
      'visual-diff',
      'tsconfig',
      'visual-diff-ui',
      'blog',
      'e2e',
      'manual',
      'storybook',
      'scripts',
      'sandcastle',
    ]);
  });

  it('gives two workspaces sharing a leaf a page each', () => {
    // Arrange
    const twin = withWorkspace('@gate/links', (ws) => ({ ...ws, path: 'apps/ui' }));

    // Act
    const params = workspaceParams(twin).map((p) => p.workspace);

    // Assert
    expect(params).toContain('packages-ui');
    expect(params).toContain('apps-ui');
    expect(params).not.toContain('ui');
  });

  it('gives two workspaces sharing a name a page each, since the address follows the path', () => {
    // Arrange
    const twin = withWorkspace('@gate/links', (ws) => ({ ...ws, name: '@gate/ui' }));

    // Act
    const params = workspaceParams(twin).map((p) => p.workspace);

    // Assert
    expect(params).toContain('ui');
    expect(params).toContain('links');
  });

  it('refuses a measurement where two workspaces would still share an address', () => {
    // Arrange
    const twin = withWorkspace('@gate/links', (ws) => ({ ...ws, path: 'apps/ui' }));
    const clash = {
      ...twin,
      workspaces: twin.workspaces.map((ws) =>
        ws.name === '@gate/logger' ? { ...ws, path: 'tools/apps-ui' } : ws,
      ),
    };

    // Act & Assert
    expect(() => workspaceParams(clash)).toThrow('/apps-ui');
  });
});

describe('workspaceHref', () => {
  it('is the page at the slug', () => {
    // Act & Assert
    expect(workspaceHref(measurement, { path: 'apps/blog' })).toBe('/blog');
  });
});

describe('workspaceView', () => {
  it('is null for a slug no workspace has', () => {
    // Act & Assert
    expect(workspaceView(measurement, 'nowhere')).toBeNull();
  });

  it('names the workspace, its path, its category and the measuring tools', () => {
    // Act
    const view = viewOf('ui');

    // Assert
    expect(view).toMatchObject({
      name: '@gate/ui',
      path: 'packages/ui',
      category: 'packages',
      tools: 'vitest 5.0.5 · fallow 3.36.0 · storybook 10.6.2',
    });
  });
});

describe('the stat tiles', () => {
  it('draws one tile per dimension, in order, for a measured package', () => {
    // Act
    const tiles = viewOf('ui').tiles;

    // Assert
    expect(tiles).toEqual([
      {
        label: 'Code',
        value: '98.9%',
        detail: '3,254 of 3,290 lines · floor 90',
        state: 'measured',
        meter: { label: 'Code: lines covered', value: 98.9, floor: 90, hue: 'chart' },
      },
      {
        label: 'Visual',
        value: '34 / 35',
        detail: 'components and boards with no gap left',
        state: 'gaps',
        meter: { label: 'Visual: checks with no gap left', value: 97.1, hue: 'chart-2' },
      },
      {
        label: 'Acceptance',
        value: '—',
        detail: 'A package is not a deployed app',
        state: 'not-applicable',
      },
      {
        label: 'Health',
        value: '0 over 20',
        detail: 'every function under the ceiling',
        state: 'measured',
        meter: {
          label: 'Health: functions under the ceiling',
          value: 100,
          hue: 'chart-4',
        },
      },
    ]);
  });

  it('says the Code card is not measured, and why, with a dashed track', () => {
    // Act
    const code = viewOf('blog').tiles[0];

    // Assert
    expect(code).toEqual({
      label: 'Code',
      value: 'none',
      detail: 'No coverage block in vitest.config',
      state: 'unmeasured',
      meter: { label: 'Code: lines covered', value: null, hue: 'chart' },
    });
  });

  it("counts an app's screens and routes, as the home counts them", () => {
    // Act
    const visual = viewOf('blog').tiles[1];

    // Assert
    expect(visual).toMatchObject({
      value: '8 / 26',
      detail: 'screens and routes with no gap left',
      state: 'gaps',
      meter: { value: 30.8 },
    });
  });

  it('never draws the Visual bar full beside a gap: a route that shifts lowers it', () => {
    // Arrange
    const isBlog = (name: string) => name === '@gate/blog';
    const quiet = {
      ...measurement,
      gaps: measurement.gaps.filter(
        (g) => !(isBlog(g.workspace) && g.dimension === 'visual'),
      ),
    };
    const whole = {
      ...quiet,
      workspaces: quiet.workspaces.map((ws) => {
        const visual = ws.dimensions.visual;
        if (!isBlog(ws.name) || visual.state !== 'measured') return ws;
        const { components, screens } = visual;
        const complete = {
          ...visual,
          components: { ...components, matched: components.storied },
          ...(screens && { screens: { ...screens, matched: screens.stories } }),
        };
        return { ...ws, dimensions: { ...ws.dimensions, visual: complete } };
      }),
    };
    const shifting = {
      ...whole,
      gaps: [
        ...whole.gaps,
        {
          id: 'layout-shift:apps/blog:/',
          dimension: 'visual' as const,
          workspace: '@gate/blog',
          kind: 'layout-shift' as const,
          subject: '/',
          title: '@gate/blog: / shifts',
        },
      ],
    };

    // Act
    const [full, short] = [whole, shifting].map((m) => viewOf('blog', m).tiles[1]);

    // Assert
    expect(full).toMatchObject({ state: 'measured', meter: { value: 100 } });
    expect(short?.state).toBe('gaps');
    expect(short?.meter?.value).toBeLessThan(100);
  });

  it('reads a workspace with no component as 0 / 0, its bar empty', () => {
    // Arrange
    const bare = withWorkspace('@gate/ui', (ws) => ({
      ...ws,
      dimensions: {
        ...ws.dimensions,
        visual: {
          dimension: 'visual',
          state: 'measured',
          components: { total: 0, storied: 0, tiled: 0, baselined: 0 },
        },
      },
    }));
    const noGap = { ...bare, gaps: [] };

    // Act
    const visual = viewOf('ui', noGap).tiles[1];

    // Assert
    expect(visual).toMatchObject({ value: '0 / 0', meter: { value: 0 } });
  });

  it('counts scenarios and features for a visited app', () => {
    // Act
    const acceptance = viewOf('blog').tiles[2];

    // Assert
    expect(acceptance).toEqual({
      label: 'Acceptance',
      value: '27',
      detail: 'scenarios in 6 features',
      state: 'measured',
      meter: { label: 'Acceptance: visited by a scenario', value: 100, hue: 'chart-3' },
    });
  });

  it('marks an app no scenario visits as a gap, with an empty bar', () => {
    // Act
    const acceptance = viewOf('manual').tiles[2];

    // Assert
    expect(acceptance).toMatchObject({
      value: '0',
      detail: 'scenarios in 0 features',
      state: 'gaps',
      meter: { value: 0 },
    });
  });

  it('counts the functions over the ceiling, one or many', () => {
    // Arrange
    const one = withWorkspace('scripts/', (ws) =>
      ws.dimensions.health.state === 'measured'
        ? {
            ...ws,
            dimensions: {
              ...ws.dimensions,
              health: { ...ws.dimensions.health, overCeiling: 1 },
            },
          }
        : ws,
    );

    // Act & Assert
    expect(viewOf('scripts').tiles[3]).toMatchObject({
      value: '3 over 20',
      detail: '3 functions over the ceiling',
    });
    expect(viewOf('scripts', one).tiles[3]?.detail).toBe('1 function over the ceiling');
  });

  it('draws no Health bar over the ceiling, where no share was measured', () => {
    // Act
    const health = viewOf('scripts').tiles[3];

    // Assert
    expect(health).toEqual({
      label: 'Health',
      value: '3 over 20',
      detail: '3 functions over the ceiling',
      state: 'measured',
    });
  });

  it('leaves the floor out of a Code card whose workspace sets none', () => {
    // Arrange
    const floorless = withWorkspace('@gate/ui', (ws) => {
      const code = ws.dimensions.code;
      if (code.state !== 'measured') return ws;
      const { floor: _floor, ...rest } = code;
      return { ...ws, dimensions: { ...ws.dimensions, code: rest } };
    });

    // Act
    const code = viewOf('ui', floorless).tiles[0];

    // Assert
    expect(code?.detail).toBe('3,254 of 3,290 lines');
    expect(code?.meter).toEqual({
      label: 'Code: lines covered',
      value: 98.9,
      hue: 'chart',
    });
  });
});

describe('the code section', () => {
  it('sizes one block per file under its tier, coloured by coverage', () => {
    // Act
    const code = viewOf('ui').code;
    if (code.state !== 'measured') throw new Error('measured');

    // Assert
    expect(code.files).toBe(33);
    expect(code.root).toMatchObject({
      label: '@gate/ui',
      detail: '3.3k lines · 98.9% lines covered',
    });
    expect(code.root.children?.map((c) => [c.label, c.detail])).toEqual([
      ['organisms', '153 lines'],
      ['atoms', '152 lines'],
      ['molecules', '77 lines'],
      ['templates', '26 lines'],
    ]);
    expect(code.root.children?.[0]?.children?.[0]).toEqual({
      label: 'PanZoom',
      detail: '96.9%',
      weight: 64,
      tone: 'success',
    });
  });

  it('tones a file under the floor as a warning and an untested one as danger', () => {
    // Act
    const code = viewOf('ui').code;
    if (code.state !== 'measured') throw new Error('measured');
    const templates = code.root.children?.find((c) => c.label === 'templates');

    // Assert
    expect(templates?.children?.map((c) => [c.label, c.tone])).toEqual([
      ['below-floor', 'warning'],
      ['PostTemplate', 'success'],
      ['no-test', 'danger'],
    ]);
  });

  it('names the legend after the floor', () => {
    // Act
    const code = viewOf('ui').code;
    if (code.state !== 'measured') throw new Error('measured');

    // Assert
    expect(code.legend).toEqual([
      { label: 'at or over the floor', tone: 'success' },
      { label: 'under the floor', tone: 'warning' },
      { label: '0%', tone: 'danger' },
    ]);
  });

  it('puts a file with no group under (root)', () => {
    // Arrange
    const ungrouped = withWorkspace('@gate/visual-diff-ui', (ws) => {
      const code = ws.dimensions.code;
      if (code.state !== 'measured') return ws;
      const files = code.files.map(({ group: _group, ...file }) => file);
      return { ...ws, dimensions: { ...ws.dimensions, code: { ...code, files } } };
    });

    // Act
    const code = viewOf('visual-diff-ui', ungrouped).code;

    // Assert
    expect(code.state === 'measured' && code.root.children?.map((c) => c.label)).toEqual([
      '(root)',
    ]);
  });

  it('says why nothing is drawn for an unmeasured workspace', () => {
    // Act & Assert
    expect(viewOf('blog').code).toEqual({
      state: 'unmeasured',
      title: 'Not measured',
      reason:
        'This workspace configures no coverage, so no file can be drawn. Its first gap is the one that fixes that.',
    });
  });

  it('says so for a workspace with no code', () => {
    // Act & Assert
    expect(viewOf('tsconfig').code).toEqual({
      state: 'not-applicable',
      title: 'Nothing to measure',
      reason: 'No code',
    });
  });
});

describe('the health section', () => {
  it("gives the workspace's own score and what fallow found under it", () => {
    // Act
    const health = viewOf('ui').health;

    // Assert
    expect(health).toMatchObject({
      title: 'Health · @gate/ui',
      score: 88.2,
      grade: 'A',
      source: 'of 100 · fallow 3.36.0',
      caption:
        'fallow on this workspace alone: no functions over the ceiling, no dead files, no dead exports, no refactor targets.',
    });
  });

  it('heads a Python workspace with its functions over the ceiling, naming the Python tools, with no score', () => {
    // Arrange: @gate/ui as the Python tools would value it, with no score or grade.
    const python = withWorkspace('@gate/ui', (ws) => ({
      ...ws,
      dimensions: {
        ...ws.dimensions,
        health: {
          dimension: 'health',
          state: 'measured',
          overCeiling: 2,
          deadFiles: 1,
          deadExports: 5,
          refactorTargets: 0,
          penalties: [],
        },
      },
    }));
    const m = { ...python, tools: { ...python.tools, complexipy: '9.0.0' } };

    // Act
    const health = viewOf('ui', m).health;

    // Assert
    expect(health).toMatchObject({
      overCeiling: 2,
      source: 'cognitive, over 20 · complexipy 9.0.0',
      caption:
        'radon, complexipy and vulture on this workspace alone: 2 functions over the ceiling, 1 dead file, 5 dead exports, no refactor targets.',
    });
    expect(health).not.toHaveProperty('score');
    expect(health?.note).toContain(
      'CRAP is not measured: it needs the coverage of a test run.',
    );
  });

  it('is null for a workspace fallow does not score', () => {
    // Act & Assert
    expect(viewOf('tsconfig').health).toBeNull();
  });

  it('draws the files three ways, CRAP first, each with its legend', () => {
    // Act
    const views = viewOf('ui').health?.views;

    // Assert
    expect(views?.map((v) => [v.value, v.label])).toEqual([
      ['crap', 'CRAP'],
      ['coverage', 'Coverage'],
      ['maintainability', 'Maintainability'],
    ]);
    expect(views?.[0]?.legend).toEqual([
      { label: 'under 15', tone: 'success' },
      { label: '15–30', tone: 'warning' },
      { label: '30 and over', tone: 'danger' },
    ]);
    expect(views?.[0]?.root.detail).toBe('3.3k lines · CRAP by file');
    expect(views?.[0]?.root.children?.[0]?.children?.[0]).toMatchObject({
      label: 'PanZoom',
      detail: 'CRAP 49.5',
      tone: 'danger',
    });
  });

  it('tones maintainability under 70 as low', () => {
    // Act
    const maintainability = viewOf('ui').health?.views.find(
      (v) => v.value === 'maintainability',
    );
    const leaves = maintainability?.root.children?.flatMap((c) => c.children ?? []);

    // Assert
    expect(leaves?.find((l) => l.label === 'PanZoom')).toMatchObject({
      detail: 'maintainability 71.3',
      tone: 'success',
    });
    expect(leaves?.filter((l) => l.tone === 'warning').map((l) => l.label)).toEqual([]);
  });

  it('draws a file fallow did not score as neutral, without a figure', () => {
    // Arrange
    const unscored = withWorkspace('@gate/ui', (ws) => {
      const code = ws.dimensions.code;
      if (code.state !== 'measured') return ws;
      const files = code.files.map(({ crap: _c, maintainability: _m, ...file }) => file);
      return { ...ws, dimensions: { ...ws.dimensions, code: { ...code, files } } };
    });

    // Act
    const crap = viewOf('ui', unscored).health?.views[0];

    // Assert
    expect(crap?.root.children?.[0]?.children?.[0]).toEqual({
      label: 'PanZoom',
      weight: 64,
      tone: 'neutral',
    });
  });

  it('has no file views where coverage is unmeasured', () => {
    // Act & Assert
    expect(viewOf('blog').health?.views).toEqual([]);
  });

  it('states the CRAP source in the note', () => {
    // Act & Assert
    expect(viewOf('ui').health?.note).toBe(
      'CRAP is estimated until the measure step feeds coverage-final.json to fallow. Maintainability: under 70 is low.',
    );
  });
});

describe('what costs the workspace points', () => {
  const withPenalties = (penalties: { name: string; points: number }[]) =>
    withWorkspace('@gate/ui', (ws) =>
      ws.dimensions.health.state === 'measured'
        ? {
            ...ws,
            dimensions: {
              ...ws.dimensions,
              health: { ...ws.dimensions.health, penalties },
            },
          }
        : ws,
    );

  it("labels the workspace's own penalties as the card reads them", () => {
    // Arrange
    const measured = withPenalties([
      { name: 'unit size', points: 10 },
      { name: 'coupling', points: 0.6 },
      { name: 'dead exports', points: 0.1 },
    ]);

    // Act
    const penalties = viewOf('ui', measured).health?.penalties;

    // Assert
    expect(penalties).toEqual([
      { name: 'Function size', points: 10 },
      { name: 'Coupling', points: 0.6 },
      { name: 'Dead exports', points: 0.1 },
    ]);
  });

  it('is empty when nothing cost points', () => {
    // Act
    const penalties = viewOf('ui', withPenalties([])).health?.penalties;

    // Assert
    expect(penalties).toEqual([]);
  });

  it("is empty, never the repository's, when the measurement recorded none", () => {
    // Act
    const penalties = viewOf('ui').health?.penalties;

    // Assert
    expect(measurement.health.penalties.length).toBeGreaterThan(0);
    expect(penalties).toEqual([]);
  });
});

describe('the health section, measured otherwise', () => {
  it('says CRAP is measured once the measure step feeds coverage to fallow', () => {
    // Arrange
    const measured = {
      ...measurement,
      health: { ...measurement.health, crapSource: 'measured' as const },
    };

    // Act
    const note = viewOf('ui', measured).health?.note;

    // Assert
    expect(note).toBe(
      'CRAP is measured from coverage-final.json. Maintainability: under 70 is low.',
    );
  });

  it('leaves the version out of the source when fallow is not among the tools', () => {
    // Arrange
    const { fallow: _fallow, ...tools } = measurement.tools;

    // Act
    const source = viewOf('ui', { ...measurement, tools }).health?.source;

    // Assert
    expect(source).toBe('of 100');
  });
});

describe('the refactor targets', () => {
  it("keeps the repository's targets under the workspace, costliest first, linked at the commit", () => {
    // Act
    const targets = viewOf('scripts').health?.targets;

    // Assert
    expect(targets).toEqual([
      {
        path: 'scripts/pen/place-tiles.js',
        href: `${BLOB}/scripts/pen/place-tiles.js`,
        action: '',
        effort: 'medium',
        priority: 35,
        prompt: '/sc:analyze scripts/pen/place-tiles.js --focus quality --depth deep',
      },
      {
        path: 'scripts/gate/manifest.mjs',
        href: `${BLOB}/scripts/gate/manifest.mjs`,
        action: '',
        effort: 'medium',
        priority: 24.1,
        prompt: '/sc:analyze scripts/gate/manifest.mjs --focus quality --depth deep',
      },
      {
        path: 'scripts/pen/board-scale-integrity.mjs',
        href: `${BLOB}/scripts/pen/board-scale-integrity.mjs`,
        action: '',
        effort: 'medium',
        priority: 22.8,
        prompt:
          '/sc:analyze scripts/pen/board-scale-integrity.mjs --focus quality --depth deep',
      },
      {
        path: 'scripts/policy.test.mjs',
        href: `${BLOB}/scripts/policy.test.mjs`,
        action: '',
        effort: 'medium',
        priority: 21.3,
        prompt: '/sc:analyze scripts/policy.test.mjs --focus quality --depth deep',
      },
    ]);
  });

  it('is empty where none falls under the workspace', () => {
    // Act & Assert
    expect(viewOf('ui').health?.targets).toEqual([]);
  });

  it("does not take a sibling whose path only starts with the workspace's", () => {
    // Act & Assert
    expect(viewOf('visual-diff').health?.targets).toEqual([]);
  });
});

describe('the files table', () => {
  it('lists the largest files first, each linked at the commit, with the shared src/ dropped', () => {
    // Act
    const files = viewOf('ui').files;

    // Assert
    expect(files?.total).toBe(33);
    expect(files?.rows.slice(0, 2)).toEqual([
      {
        path: 'organisms/PanZoom/PanZoom.tsx',
        href: `${BLOB}/packages/ui/src/organisms/PanZoom/PanZoom.tsx`,
        lines: 64,
        covered: 62,
        pct: '96.9%',
        tone: 'success',
        command:
          '/sc:test packages/ui/src/organisms/PanZoom/PanZoom.tsx --type unit --coverage',
        maintainability: {
          value: '71.3',
          tone: 'success',
          command:
            '/sc:analyze packages/ui/src/organisms/PanZoom/PanZoom.tsx --focus quality --depth deep',
        },
        crap: {
          value: '49.5',
          tone: 'danger',
          command:
            '/sc:improve packages/ui/src/organisms/PanZoom/PanZoom.tsx --type maintainability --safe',
        },
      },
      {
        path: 'organisms/Table/Table.tsx',
        href: `${BLOB}/packages/ui/src/organisms/Table/Table.tsx`,
        lines: 41,
        covered: 41,
        pct: '100%',
        tone: 'success',
        command:
          '/sc:test packages/ui/src/organisms/Table/Table.tsx --type unit --coverage',
        maintainability: {
          value: '77.9',
          tone: 'success',
          command:
            '/sc:analyze packages/ui/src/organisms/Table/Table.tsx --focus quality --depth deep',
        },
        crap: {
          value: '6',
          tone: 'success',
          command:
            '/sc:improve packages/ui/src/organisms/Table/Table.tsx --type maintainability --safe',
        },
      },
    ]);
  });

  it('tones Maintainability and CRAP as the icicle paints them', () => {
    // Act
    const rows = viewOf('ui').files!.rows;
    const of = (path: string) => rows.find((r) => r.path === path)!;

    // Assert
    expect(of('templates/sample/below-floor.ts').crap).toMatchObject({
      value: '16.2',
      tone: 'warning',
    });
    expect(of('templates/sample/no-test.ts').crap).toMatchObject({
      value: '30.6',
      tone: 'danger',
    });
  });

  it('gives no figure where fallow recorded none for the file', () => {
    // Arrange
    const bare = withWorkspace('@gate/ui', (ws) => {
      const code = ws.dimensions.code;
      if (code.state !== 'measured') return ws;
      const files = code.files.map(({ crap: _crap, maintainability: _mi, ...f }) => f);
      return { ...ws, dimensions: { ...ws.dimensions, code: { ...code, files } } };
    });

    // Act
    const row = viewOf('ui', bare).files!.rows[0];

    // Assert
    expect(row?.maintainability).toBeNull();
    expect(row?.crap).toBeNull();
  });

  it('shows every file under 100%, and folds the rest into one line', () => {
    // Act
    const files = viewOf('ui').files;

    // Assert
    expect(files?.rows.map((r) => r.lines)).toEqual([
      64, 41, 33, 24, 22, 19, 18, 16, 14, 12, 11, 10, 8,
    ]);
    expect(files?.rows.at(-1)).toMatchObject({
      path: 'templates/sample/no-test.ts',
      pct: '0%',
      tone: 'danger',
    });
    expect(files?.more).toBe('20 more files, each at 100%');
  });

  it('keeps paths whole when the files share no folder', () => {
    // Act
    const rows = viewOf('visual-diff-ui').files?.rows;

    // Assert
    expect(rows?.map((r) => r.path)).toEqual([
      'lib/jobs.ts',
      'lib/comparison.ts',
      'components/RunPanel.tsx',
    ]);
  });

  it('folds nothing when every file fits', () => {
    // Act & Assert
    expect(viewOf('visual-diff-ui').files?.more).toBeNull();
  });

  it('is null where coverage is unmeasured', () => {
    // Act & Assert
    expect(viewOf('blog').files).toBeNull();
  });

  it('is empty, with nothing folded, for a measured workspace with no file', () => {
    // Arrange
    const empty = withWorkspace('@gate/ui', (ws) =>
      ws.dimensions.code.state === 'measured'
        ? {
            ...ws,
            dimensions: { ...ws.dimensions, code: { ...ws.dimensions.code, files: [] } },
          }
        : ws,
    );

    // Act & Assert
    expect(viewOf('ui', empty).files).toEqual({ total: 0, rows: [], more: null });
  });
});

describe('the gaps', () => {
  it("groups the workspace's gaps by dimension, in order", () => {
    // Act
    const gaps = viewOf('blog').gaps;

    // Assert
    expect(gaps.count).toBe(19);
    expect(gaps.groups.map((g) => [g.label, g.rows.length])).toEqual([
      ['Code', 1],
      ['Visual', 18],
    ]);
    expect(gaps.groups[0]?.rows[0]).toEqual({
      id: 'unmeasured-workspace:apps/blog',
      anchor: 'gap-unmeasured-workspace:apps/blog',
      title: '@gate/blog: measure coverage',
      kind: 'unmeasured-workspace',
      prompt:
        "/sc:implement measure coverage in apps/blog: a vitest coverage run whose summary the census reads, beside the workspace's existing tests",
    });
  });

  it('is empty for a workspace with none', () => {
    // Act & Assert
    expect(viewOf('tsconfig').gaps).toEqual({ count: 0, groups: [], exceptions: [] });
  });
});

describe('the inventory', () => {
  it("lists a package's components with what each has and where to open it", () => {
    // Act
    const inventory = viewOf('ui').inventory;

    // Assert
    expect(inventory?.heading).toBe('Components');
    expect(inventory?.count).toBe(31);
    expect(inventory?.rows[0]).toEqual({
      key: 'Badge',
      name: 'Badge',
      tier: 'atoms',
      story: true,
      tiled: true,
      baselined: true,
      complete: true,
      links: [
        {
          label: 'Storybook',
          href: 'https://storybook.carloslima.dev/index.html?path=/docs/atoms-badge--docs',
        },
        { label: 'board', href: `${BLOB}/designs/exports/01-atoms.png` },
        {
          label: 'set',
          href: '/api/visual-diff/set/baselines/shot/atoms__desktop__light__atoms-badge--neutral',
        },
      ],
    });
  });

  it('opens the first story and the tier section where the measurement recorded no docs page or shot', () => {
    // Arrange
    const before = withInventory(
      '@gate/ui',
      ({ docs: _docs, shot: _shot, ...item }) => item,
    );

    // Act
    const links = viewOf('ui', before).inventory?.rows[0]?.links;

    // Assert
    expect(links).toEqual([
      {
        label: 'Storybook',
        href: 'https://storybook.carloslima.dev/index.html?path=/story/atoms-badge--default',
      },
      { label: 'board', href: `${BLOB}/designs/exports/01-atoms.png` },
      {
        label: 'set',
        href: '/api/visual-diff/set/baselines#vd-tier-atoms',
      },
    ]);
  });

  it("encodes a shot's variant key as one path segment", () => {
    // Arrange
    const odd = withInventory('@gate/ui', (item, i) =>
      i === 0 ? { ...item, shot: 'atoms__desktop__light__a/b#c' } : item,
    );

    // Act
    const set = viewOf('ui', odd).inventory?.rows[0]?.links.at(-1);

    // Assert
    expect(set?.href).toBe(
      '/api/visual-diff/set/baselines/shot/atoms__desktop__light__a%2Fb%23c',
    );
  });

  it('shows the first ten and every incomplete one, and folds the rest', () => {
    // Arrange
    const inventory = viewOf('ui').inventory!;

    // Act
    const folded = foldInventory(inventory.rows, ALL, inventory.noun);

    // Assert
    expect(folded.rows).toHaveLength(11);
    expect(folded.rows.at(-1)).toEqual({
      key: 'Stack',
      name: 'Stack',
      tier: 'atoms',
      story: false,
      tiled: false,
      baselined: false,
      complete: false,
      links: [],
    });
    expect(folded.more).toBe('20 more components, each with all three');
  });

  it('folds within the tier a filter picks', () => {
    // Arrange
    const inventory = viewOf('ui').inventory!;

    // Act
    const folded = foldInventory(inventory.rows, 'molecules', inventory.noun);

    // Assert
    expect(folded.rows.every((row) => row.tier === 'molecules')).toBe(true);
    expect(folded.rows).toHaveLength(8);
    expect(folded.more).toBeNull();
  });

  it('counts the components with all three, the badge beside the heading', () => {
    // Act
    const inventory = viewOf('ui').inventory!;

    // Assert
    expect(inventory.complete).toBe(30);
  });

  it('lists only the incomplete ones when that filter is picked', () => {
    // Arrange
    const inventory = viewOf('ui').inventory!;

    // Act
    const folded = foldInventory(inventory.rows, INCOMPLETE, inventory.noun);

    // Assert
    expect(folded.rows.map((row) => row.name)).toEqual(['Stack']);
    expect(folded.more).toBeNull();
  });

  it('shows every row a filter picks once expanded', () => {
    // Arrange
    const inventory = viewOf('ui').inventory!;

    // Act
    const expanded = foldInventory(inventory.rows, ALL, inventory.noun, true);

    // Assert
    expect(expanded.rows).toHaveLength(31);
    expect(expanded.more).toBeNull();
  });

  it('offers All, the incomplete ones, and each tier with its count; no filter when no option narrows the rows', () => {
    // Act
    const ui = viewOf('ui').inventory!;
    const blog = viewOf('blog').inventory!;

    // Assert
    expect(ui.tiers).toEqual([
      { value: ALL, label: 'All' },
      { value: INCOMPLETE, label: 'Incomplete 1' },
      { value: 'atoms', label: 'atoms 18' },
      { value: 'molecules', label: 'molecules 8' },
      { value: 'organisms', label: 'organisms 5' },
    ]);
    expect(blog.tiers).toBeNull();
  });

  it("lists an app's screens by page and state, without a board where there is no tile", () => {
    // Act
    const inventory = viewOf('blog').inventory;

    // Assert
    expect(inventory?.heading).toBe('Screens');
    expect(inventory?.count).toBe(8);
    expect(foldInventory(inventory!.rows, ALL, inventory!.noun).more).toBeNull();
    expect(inventory?.rows[0]).toEqual({
      key: 'screens-blog-about--default',
      name: 'about · default',
      tier: 'screens',
      story: true,
      tiled: false,
      baselined: true,
      complete: false,
      links: [
        {
          label: 'Storybook',
          href: 'https://storybook.carloslima.dev/index.html?path=/story/screens-blog-about--default',
        },
        {
          label: 'set',
          href: '/api/visual-diff/set/baselines/shot/screens__desktop__light__screens-blog-about--default',
        },
      ],
    });
  });

  it("strips the app's own story prefix literally, a dot in the folder name matching only a dot", () => {
    // Arrange
    // Regression: the prefix was a RegExp, so `b.og` also matched `blog`.
    const dotted = withWorkspace('@gate/blog', (ws) => ({ ...ws, path: 'apps/b.og' }));

    // Act
    const inventory = viewOf('b.og', dotted).inventory;

    // Assert
    expect(inventory?.rows[0]?.name).toBe('screens-blog-about · default');
  });

  it('is null where the measurement lists nothing', () => {
    // Act & Assert
    expect(viewOf('manual').inventory).toBeNull();
    expect(viewOf('tsconfig').inventory).toBeNull();
  });
});

describe('the tile distances', () => {
  const tiles = (distances: readonly number[]) =>
    withWorkspace('@gate/ui', (ws) => {
      const visual = ws.dimensions.visual;
      if (visual.state !== 'measured') throw new Error('the sample measures @gate/ui');
      const rows = distances.map((distance, i) => ({
        key: `atoms__desktop__light__atoms-x--n${i}`,
        board: '01-atoms',
        distance,
        ...(i === 0 ? { sizeDelta: '10×10 → 10×12' } : {}),
      }));
      return {
        ...ws,
        dimensions: { ...ws.dimensions, visual: { ...visual, tileDistances: rows } },
      };
    });

  it('is null for a workspace with no distances', () => {
    // Act
    const view = viewOf('blog');

    // Assert
    expect(view.tileDistances).toBeNull();
  });

  it('counts every band and the rows past the line', () => {
    // Arrange
    const m = tiles([100, 60, 30, 10, 0, 0, 0]);

    // Act
    const view = viewOf('ui', m).tileDistances;

    // Assert
    expect(view?.count).toBe(7);
    expect(view?.far).toBe(2);
    expect(view?.bands).toEqual([
      { label: '0–5 %', count: 3, far: false },
      { label: '5–25 %', count: 1, far: false },
      { label: '25–50 %', count: 1, far: false },
      { label: 'over 50 %', count: 2, far: true },
    ]);
  });

  it('lists the five farthest, each with its size change and shot view', () => {
    // Arrange
    const m = tiles([100, 60, 30, 10, 0, 0, 0]);

    // Act
    const view = viewOf('ui', m).tileDistances;

    // Assert
    expect(view?.rows).toHaveLength(5);
    expect(view?.rows[0]).toEqual({
      key: 'atoms__desktop__light__atoms-x--n0',
      board: '01-atoms',
      distance: '100 %',
      far: true,
      size: '10×10 → 10×12',
      href: '/api/visual-diff/set/baselines/shot/atoms__desktop__light__atoms-x--n0',
    });
    expect(view?.rows[2]?.far).toBe(false);
    expect(view?.foot).toBe('The 5 farthest of 7, farthest first.');
  });

  it('says every row is listed when there are five or fewer', () => {
    // Arrange
    const m = tiles([0, 0]);

    // Act
    const view = viewOf('ui', m).tileDistances;

    // Assert
    expect(view?.foot).toBe('Every one of 2, farthest first.');
  });

  it("reads the sample's own @gate/ui rows, farthest first", () => {
    // Act
    const view = viewOf('ui').tileDistances;

    // Assert
    expect(view?.count).toBe(288);
    expect(view?.bands.map((band) => band.count)).toEqual([268, 15, 3, 2]);
    expect(view?.rows[0]?.key).toBe('atoms__desktop__dark__atoms-meter--full');
  });
});
