import { describe, expect, it } from 'vitest';

import type { InventoryItem, Measurement, Workspace } from '@/lib/measurement.ts';
import {
  ALL,
  foldInventory,
  INCOMPLETE,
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
    const leaf = workspaceLeaf({ path: 'packages/visual-diff' });

    expect(leaf).toBe('visual-diff');
  });

  it('drops the leading dot of a hidden directory', () => {
    const leaf = workspaceLeaf({ path: '.sandcastle' });

    expect(leaf).toBe('sandcastle');
  });

  it('is root for the single package a repository is at its own root', () => {
    const leaf = workspaceLeaf({ path: '.' });

    expect(leaf).toBe('root');
  });
});

describe('workspaceSlug', () => {
  it('is the leaf when no other workspace shares it', () => {
    const ws = { path: 'packages/visual-diff' };

    const slug = workspaceSlug(measurement, ws);

    expect(slug).toBe('visual-diff');
  });

  it('is the whole path when another workspace shares the leaf', () => {
    // Regression: trucutru's apps/dictation and packages/dictation both took /dictation,
    // and the throw took every workspace page down with it.
    const twin = withWorkspace('@gate/links', (ws) => ({ ...ws, path: 'apps/ui' }));

    const slugs = [
      workspaceSlug(twin, { path: 'packages/ui' }),
      workspaceSlug(twin, { path: 'apps/ui' }),
    ];

    expect(slugs).toEqual(['packages-ui', 'apps-ui']);
  });

  it('joins every segment of a nested path', () => {
    const twin = withWorkspace('@gate/links', (ws) => ({
      ...ws,
      path: 'packages/variants/ui',
    }));

    const slug = workspaceSlug(twin, { path: 'packages/variants/ui' });

    expect(slug).toBe('packages-variants-ui');
  });

  it('is root for a workspace at the repository root', () => {
    const atRoot = withWorkspace('@gate/blog', (ws) => ({ ...ws, path: '.' }));

    const slug = workspaceSlug(atRoot, { path: '.' });

    expect(slug).toBe('root');
  });

  it('refuses a workspace the measurement does not list', () => {
    expect(() => workspaceSlug(measurement, { path: 'packages/nowhere' })).toThrow(
      'packages/nowhere',
    );
  });
});

describe('workspaceParams', () => {
  it("is one param per workspace and pseudo-workspace in the measurement, in the file's order", () => {
    const params = workspaceParams(measurement);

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
    const twin = withWorkspace('@gate/links', (ws) => ({ ...ws, path: 'apps/ui' }));

    const params = workspaceParams(twin).map((p) => p.workspace);

    expect(params).toContain('packages-ui');
    expect(params).toContain('apps-ui');
    expect(params).not.toContain('ui');
  });

  it('gives two workspaces sharing a name a page each, since the address follows the path', () => {
    const twin = withWorkspace('@gate/links', (ws) => ({ ...ws, name: '@gate/ui' }));

    const params = workspaceParams(twin).map((p) => p.workspace);

    expect(params).toContain('ui');
    expect(params).toContain('links');
  });

  it('refuses a measurement where two workspaces would still share an address', () => {
    const twin = withWorkspace('@gate/links', (ws) => ({ ...ws, path: 'apps/ui' }));
    const clash = {
      ...twin,
      workspaces: twin.workspaces.map((ws) =>
        ws.name === '@gate/logger' ? { ...ws, path: 'tools/apps-ui' } : ws,
      ),
    };

    expect(() => workspaceParams(clash)).toThrow('/apps-ui');
  });
});

describe('workspaceHref', () => {
  it('is the page at the slug', () => {
    expect(workspaceHref(measurement, { path: 'apps/blog' })).toBe('/blog');
  });
});

describe('workspaceView', () => {
  it('is null for a slug no workspace has', () => {
    expect(workspaceView(measurement, 'nowhere')).toBeNull();
  });

  it('names the workspace, its path, its category and the measuring tools', () => {
    const view = viewOf('ui');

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
    const tiles = viewOf('ui').tiles;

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
        value: '30 / 31',
        detail: 'components with a story, a tile and a baseline',
        state: 'gaps',
        meter: { label: 'Visual: components complete', value: 96.8, hue: 'chart-2' },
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
    const code = viewOf('blog').tiles[0];

    expect(code).toEqual({
      label: 'Code',
      value: 'none',
      detail: 'No coverage block in vitest.config',
      state: 'unmeasured',
      meter: { label: 'Code: lines covered', value: null, hue: 'chart' },
    });
  });

  it("counts an app's screens, not its components", () => {
    const visual = viewOf('blog').tiles[1];

    expect(visual).toMatchObject({
      value: '0 / 8',
      detail: 'screens with a tile and a baseline',
      state: 'gaps',
      meter: { value: 0 },
    });
  });

  it('reads a workspace with no component as 0 / 0, its bar empty', () => {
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

    const visual = viewOf('ui', bare).tiles[1];

    expect(visual).toMatchObject({ value: '0 / 0', meter: { value: 0 } });
  });

  it('counts scenarios and features for a visited app', () => {
    const acceptance = viewOf('blog').tiles[2];

    expect(acceptance).toEqual({
      label: 'Acceptance',
      value: '27',
      detail: 'scenarios in 6 features',
      state: 'measured',
      meter: { label: 'Acceptance: visited by a scenario', value: 100, hue: 'chart-3' },
    });
  });

  it('marks an app no scenario visits as a gap, with an empty bar', () => {
    const acceptance = viewOf('manual').tiles[2];

    expect(acceptance).toMatchObject({
      value: '0',
      detail: 'scenarios in 0 features',
      state: 'gaps',
      meter: { value: 0 },
    });
  });

  it('counts the functions over the ceiling, one or many', () => {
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

    expect(viewOf('scripts').tiles[3]).toMatchObject({
      value: '3 over 20',
      detail: '3 functions over the ceiling',
    });
    expect(viewOf('scripts', one).tiles[3]?.detail).toBe('1 function over the ceiling');
  });

  it('draws no Health bar over the ceiling, where no share was measured', () => {
    const health = viewOf('scripts').tiles[3];

    expect(health).toEqual({
      label: 'Health',
      value: '3 over 20',
      detail: '3 functions over the ceiling',
      state: 'measured',
    });
  });

  it('leaves the floor out of a Code card whose workspace sets none', () => {
    const floorless = withWorkspace('@gate/ui', (ws) => {
      const code = ws.dimensions.code;
      if (code.state !== 'measured') return ws;
      const { floor: _floor, ...rest } = code;
      return { ...ws, dimensions: { ...ws.dimensions, code: rest } };
    });

    const code = viewOf('ui', floorless).tiles[0];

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
    const code = viewOf('ui').code;
    if (code.state !== 'measured') throw new Error('measured');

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
    const code = viewOf('ui').code;
    if (code.state !== 'measured') throw new Error('measured');
    const templates = code.root.children?.find((c) => c.label === 'templates');

    expect(templates?.children?.map((c) => [c.label, c.tone])).toEqual([
      ['below-floor', 'warning'],
      ['PostTemplate', 'success'],
      ['no-test', 'danger'],
    ]);
  });

  it('names the legend after the floor', () => {
    const code = viewOf('ui').code;
    if (code.state !== 'measured') throw new Error('measured');

    expect(code.legend).toEqual([
      { label: 'at or over the floor', tone: 'success' },
      { label: 'under the floor', tone: 'warning' },
      { label: '0%', tone: 'danger' },
    ]);
  });

  it('puts a file with no group under (root)', () => {
    const ungrouped = withWorkspace('@gate/visual-diff-ui', (ws) => {
      const code = ws.dimensions.code;
      if (code.state !== 'measured') return ws;
      const files = code.files.map(({ group: _group, ...file }) => file);
      return { ...ws, dimensions: { ...ws.dimensions, code: { ...code, files } } };
    });

    const code = viewOf('visual-diff-ui', ungrouped).code;

    expect(code.state === 'measured' && code.root.children?.map((c) => c.label)).toEqual([
      '(root)',
    ]);
  });

  it('says why nothing is drawn for an unmeasured workspace', () => {
    expect(viewOf('blog').code).toEqual({
      state: 'unmeasured',
      title: 'Not measured',
      reason:
        'This workspace configures no coverage, so no file can be drawn. Its first gap is the one that fixes that.',
    });
  });

  it('says so for a workspace with no code', () => {
    expect(viewOf('tsconfig').code).toEqual({
      state: 'not-applicable',
      title: 'Nothing to measure',
      reason: 'No code',
    });
  });
});

describe('the health section', () => {
  it("gives the workspace's own score and what fallow found under it", () => {
    const health = viewOf('ui').health;

    expect(health).toMatchObject({
      title: 'Health · @gate/ui',
      score: 88.2,
      grade: 'A',
      source: 'of 100 · fallow 3.36.0',
      caption:
        'fallow on this workspace alone: no functions over the ceiling, no dead files, no dead exports, no refactor targets.',
    });
  });

  it('is null for a workspace fallow does not score', () => {
    expect(viewOf('tsconfig').health).toBeNull();
  });

  it('draws the files three ways, CRAP first, each with its legend', () => {
    const views = viewOf('ui').health?.views;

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
    const maintainability = viewOf('ui').health?.views.find(
      (v) => v.value === 'maintainability',
    );
    const leaves = maintainability?.root.children?.flatMap((c) => c.children ?? []);

    expect(leaves?.find((l) => l.label === 'PanZoom')).toMatchObject({
      detail: 'maintainability 71.3',
      tone: 'success',
    });
    expect(leaves?.filter((l) => l.tone === 'warning').map((l) => l.label)).toEqual([]);
  });

  it('draws a file fallow did not score as neutral, without a figure', () => {
    const unscored = withWorkspace('@gate/ui', (ws) => {
      const code = ws.dimensions.code;
      if (code.state !== 'measured') return ws;
      const files = code.files.map(({ crap: _c, maintainability: _m, ...file }) => file);
      return { ...ws, dimensions: { ...ws.dimensions, code: { ...code, files } } };
    });

    const crap = viewOf('ui', unscored).health?.views[0];

    expect(crap?.root.children?.[0]?.children?.[0]).toEqual({
      label: 'PanZoom',
      weight: 64,
      tone: 'neutral',
    });
  });

  it('has no file views where coverage is unmeasured', () => {
    expect(viewOf('blog').health?.views).toEqual([]);
  });

  it('states the CRAP source in the note', () => {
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
    const measured = withPenalties([
      { name: 'unit size', points: 10 },
      { name: 'coupling', points: 0.6 },
      { name: 'dead exports', points: 0.1 },
    ]);

    const penalties = viewOf('ui', measured).health?.penalties;

    expect(penalties).toEqual([
      { name: 'Function size', points: 10 },
      { name: 'Coupling', points: 0.6 },
      { name: 'Dead exports', points: 0.1 },
    ]);
  });

  it('is empty when nothing cost points', () => {
    const penalties = viewOf('ui', withPenalties([])).health?.penalties;

    expect(penalties).toEqual([]);
  });

  it("is empty, never the repository's, when the measurement recorded none", () => {
    const penalties = viewOf('ui').health?.penalties;

    expect(measurement.health.penalties.length).toBeGreaterThan(0);
    expect(penalties).toEqual([]);
  });
});

describe('the health section, measured otherwise', () => {
  it('says CRAP is measured once the measure step feeds coverage to fallow', () => {
    const measured = {
      ...measurement,
      health: { ...measurement.health, crapSource: 'measured' as const },
    };

    const note = viewOf('ui', measured).health?.note;

    expect(note).toBe(
      'CRAP is measured from coverage-final.json. Maintainability: under 70 is low.',
    );
  });

  it('leaves the version out of the source when fallow is not among the tools', () => {
    const { fallow: _fallow, ...tools } = measurement.tools;

    const source = viewOf('ui', { ...measurement, tools }).health?.source;

    expect(source).toBe('of 100');
  });
});

describe('the refactor targets', () => {
  it("keeps the repository's targets under the workspace, costliest first, linked at the commit", () => {
    const targets = viewOf('scripts').health?.targets;

    expect(targets).toEqual([
      {
        path: 'scripts/pen/place-tiles.js',
        href: `${BLOB}/scripts/pen/place-tiles.js`,
        action: '',
        effort: 'medium',
        priority: 35,
      },
      {
        path: 'scripts/gate/manifest.mjs',
        href: `${BLOB}/scripts/gate/manifest.mjs`,
        action: '',
        effort: 'medium',
        priority: 24.1,
      },
      {
        path: 'scripts/pen/board-scale-integrity.mjs',
        href: `${BLOB}/scripts/pen/board-scale-integrity.mjs`,
        action: '',
        effort: 'medium',
        priority: 22.8,
      },
      {
        path: 'scripts/policy.test.mjs',
        href: `${BLOB}/scripts/policy.test.mjs`,
        action: '',
        effort: 'medium',
        priority: 21.3,
      },
    ]);
  });

  it('is empty where none falls under the workspace', () => {
    expect(viewOf('ui').health?.targets).toEqual([]);
  });

  it("does not take a sibling whose path only starts with the workspace's", () => {
    expect(viewOf('visual-diff').health?.targets).toEqual([]);
  });
});

describe('the files table', () => {
  it('lists the largest files first, each linked at the commit, with the shared src/ dropped', () => {
    const files = viewOf('ui').files;

    expect(files?.total).toBe(33);
    expect(files?.rows.slice(0, 2)).toEqual([
      {
        path: 'organisms/PanZoom/PanZoom.tsx',
        href: `${BLOB}/packages/ui/src/organisms/PanZoom/PanZoom.tsx`,
        lines: 64,
        covered: 62,
        pct: '96.9%',
        tone: 'success',
        maintainability: { value: '71.3', tone: 'success' },
        crap: { value: '49.5', tone: 'danger' },
      },
      {
        path: 'organisms/Table/Table.tsx',
        href: `${BLOB}/packages/ui/src/organisms/Table/Table.tsx`,
        lines: 41,
        covered: 41,
        pct: '100%',
        tone: 'success',
        maintainability: { value: '77.9', tone: 'success' },
        crap: { value: '6', tone: 'success' },
      },
    ]);
  });

  it('tones Maintainability and CRAP as the icicle paints them', () => {
    const rows = viewOf('ui').files!.rows;
    const of = (path: string) => rows.find((r) => r.path === path)!;

    expect(of('templates/sample/below-floor.ts').crap).toEqual({
      value: '16.2',
      tone: 'warning',
    });
    expect(of('templates/sample/no-test.ts').crap).toEqual({
      value: '30.6',
      tone: 'danger',
    });
  });

  it('gives no figure where fallow recorded none for the file', () => {
    const bare = withWorkspace('@gate/ui', (ws) => {
      const code = ws.dimensions.code;
      if (code.state !== 'measured') return ws;
      const files = code.files.map(({ crap: _crap, maintainability: _mi, ...f }) => f);
      return { ...ws, dimensions: { ...ws.dimensions, code: { ...code, files } } };
    });

    const row = viewOf('ui', bare).files!.rows[0];

    expect(row?.maintainability).toBeNull();
    expect(row?.crap).toBeNull();
  });

  it('shows every file under 100%, and folds the rest into one line', () => {
    const files = viewOf('ui').files;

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
    const rows = viewOf('visual-diff-ui').files?.rows;

    expect(rows?.map((r) => r.path)).toEqual([
      'lib/jobs.ts',
      'lib/comparison.ts',
      'components/RunPanel.tsx',
    ]);
  });

  it('folds nothing when every file fits', () => {
    expect(viewOf('visual-diff-ui').files?.more).toBeNull();
  });

  it('is null where coverage is unmeasured', () => {
    expect(viewOf('blog').files).toBeNull();
  });

  it('is empty, with nothing folded, for a measured workspace with no file', () => {
    const empty = withWorkspace('@gate/ui', (ws) =>
      ws.dimensions.code.state === 'measured'
        ? {
            ...ws,
            dimensions: { ...ws.dimensions, code: { ...ws.dimensions.code, files: [] } },
          }
        : ws,
    );

    expect(viewOf('ui', empty).files).toEqual({ total: 0, rows: [], more: null });
  });
});

describe('the gaps', () => {
  it("groups the workspace's gaps by dimension, in order", () => {
    const gaps = viewOf('blog').gaps;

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
    expect(viewOf('tsconfig').gaps).toEqual({ count: 0, groups: [] });
  });
});

describe('the inventory', () => {
  it("lists a package's components with what each has and where to open it", () => {
    const inventory = viewOf('ui').inventory;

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
          href: 'https://visual-diff-ui.carloslima.dev/set/baselines/shot/atoms__desktop__light__atoms-badge--neutral',
        },
      ],
    });
  });

  it('opens the first story and the tier section where the measurement recorded no docs page or shot', () => {
    const before = withInventory(
      '@gate/ui',
      ({ docs: _docs, shot: _shot, ...item }) => item,
    );

    const links = viewOf('ui', before).inventory?.rows[0]?.links;

    expect(links).toEqual([
      {
        label: 'Storybook',
        href: 'https://storybook.carloslima.dev/index.html?path=/story/atoms-badge--default',
      },
      { label: 'board', href: `${BLOB}/designs/exports/01-atoms.png` },
      {
        label: 'set',
        href: 'https://visual-diff-ui.carloslima.dev/set/baselines#vd-tier-atoms',
      },
    ]);
  });

  it("encodes a shot's variant key as one path segment", () => {
    const odd = withInventory('@gate/ui', (item, i) =>
      i === 0 ? { ...item, shot: 'atoms__desktop__light__a/b#c' } : item,
    );

    const set = viewOf('ui', odd).inventory?.rows[0]?.links.at(-1);

    expect(set?.href).toBe(
      'https://visual-diff-ui.carloslima.dev/set/baselines/shot/atoms__desktop__light__a%2Fb%23c',
    );
  });

  it('shows the first ten and every incomplete one, and folds the rest', () => {
    const inventory = viewOf('ui').inventory!;

    const folded = foldInventory(inventory.rows, ALL, inventory.noun);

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
    const inventory = viewOf('ui').inventory!;

    const folded = foldInventory(inventory.rows, 'molecules', inventory.noun);

    expect(folded.rows.every((row) => row.tier === 'molecules')).toBe(true);
    expect(folded.rows).toHaveLength(8);
    expect(folded.more).toBeNull();
  });

  it('counts the components with all three, the badge beside the heading', () => {
    const inventory = viewOf('ui').inventory!;

    expect(inventory.complete).toBe(30);
  });

  it('lists only the incomplete ones when that filter is picked', () => {
    const inventory = viewOf('ui').inventory!;

    const folded = foldInventory(inventory.rows, INCOMPLETE, inventory.noun);

    expect(folded.rows.map((row) => row.name)).toEqual(['Stack']);
    expect(folded.more).toBeNull();
  });

  it('shows every row a filter picks once expanded', () => {
    const inventory = viewOf('ui').inventory!;

    const expanded = foldInventory(inventory.rows, ALL, inventory.noun, true);

    expect(expanded.rows).toHaveLength(31);
    expect(expanded.more).toBeNull();
  });

  it('offers All, the incomplete ones, and each tier with its count; no filter when no option narrows the rows', () => {
    const ui = viewOf('ui').inventory!;
    const blog = viewOf('blog').inventory!;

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
    const inventory = viewOf('blog').inventory;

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
          href: 'https://visual-diff-ui.carloslima.dev/set/baselines/shot/screens__desktop__light__screens-blog-about--default',
        },
      ],
    });
  });

  it("strips the app's own story prefix literally, a dot in the folder name matching only a dot", () => {
    // Regression: the prefix was a RegExp, so `b.og` also matched `blog`.
    const dotted = withWorkspace('@gate/blog', (ws) => ({ ...ws, path: 'apps/b.og' }));

    const inventory = viewOf('b.og', dotted).inventory;

    expect(inventory?.rows[0]?.name).toBe('screens-blog-about · default');
  });

  it('is null where the measurement lists nothing', () => {
    expect(viewOf('manual').inventory).toBeNull();
    expect(viewOf('tsconfig').inventory).toBeNull();
  });
});
