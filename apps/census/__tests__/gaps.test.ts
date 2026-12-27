import { describe, expect, it } from 'vitest';

import {
  deriveGaps,
  gapId,
  type HealthReports,
  type VisualSubjects,
} from '@/lib/gaps.ts';
import { FEATURE_MAP } from '@/lib/features.ts';
import type { DimensionValue, Workspace } from '@/lib/measurement.ts';

const notApplicable = (dimension: DimensionValue['dimension']): DimensionValue =>
  ({ dimension, state: 'not-applicable', reason: 'n/a' }) as DimensionValue;

const NONE: VisualSubjects = { incomplete: [], unstoried: [], routes: [] };

/** A workspace with every dimension not applicable; each test lights the one it needs. */
function workspace(
  name: string,
  path: string,
  dimensions: Partial<Workspace['dimensions']> = {},
): Workspace {
  return {
    name,
    path,
    category: path.startsWith('apps/') ? 'apps' : 'packages',
    dimensions: {
      code: notApplicable('code'),
      visual: notApplicable('visual'),
      acceptance: notApplicable('acceptance'),
      health: notApplicable('health'),
      ...dimensions,
    } as Workspace['dimensions'],
  };
}

const measuredCode = (
  files: { path: string; covered: number; total: number; testedAsProcess?: true }[],
) =>
  ({
    dimension: 'code',
    state: 'measured',
    lines: { covered: 1, total: 1, pct: 100 },
    staticReachPct: 100,
    files: files.map((f) => ({
      path: f.path,
      lines: { covered: f.covered, total: f.total, pct: 0 },
      ...(f.testedAsProcess ? { testedAsProcess: f.testedAsProcess } : {}),
    })),
  }) as const;

const acceptance = (scenarios: number): Workspace['dimensions']['acceptance'] => ({
  dimension: 'acceptance',
  state: 'measured',
  scenarios,
  features: [],
});

describe('gapId', () => {
  it('omits the subject when it is the workspace itself', () => {
    // Act
    const id = gapId('app-unvisited', 'apps/manual');

    // Assert
    expect(id).toBe('app-unvisited:apps/manual');
  });

  it('appends the subject after the workspace path', () => {
    // Act
    const id = gapId('uncovered-file', 'apps/manual', 'lib/sources.ts');

    // Assert
    expect(id).toBe('uncovered-file:apps/manual:lib/sources.ts');
  });
});

describe('deriveGaps', () => {
  describe('unmeasured-workspace', () => {
    it('is a gap when the Code dimension is unmeasured', () => {
      // Arrange
      const blog = workspace('@gate/blog', 'apps/blog', {
        code: { dimension: 'code', state: 'unmeasured', reason: 'No coverage block' },
      });

      // Act
      const gaps = deriveGaps([blog], {});

      // Assert
      expect(gaps).toEqual([
        {
          id: 'unmeasured-workspace:apps/blog',
          dimension: 'code',
          workspace: '@gate/blog',
          kind: 'unmeasured-workspace',
          subject: 'apps/blog',
          title: '@gate/blog: measure coverage',
        },
      ]);
    });

    it('is no gap when the Code dimension is measured', () => {
      // Arrange
      const ui = workspace('@gate/ui', 'packages/ui', { code: measuredCode([]) });

      // Act
      const gaps = deriveGaps([ui], {});

      // Assert
      expect(gaps).toEqual([]);
    });
  });

  describe('uncovered-file', () => {
    it('is a gap for a file with lines and none covered', () => {
      // Arrange
      const manual = workspace('@gate/manual', 'apps/manual', {
        code: measuredCode([{ path: 'lib/sources.ts', covered: 0, total: 12 }]),
      });

      // Act
      const gaps = deriveGaps([manual], {});

      // Assert
      expect(gaps).toEqual([
        {
          id: 'uncovered-file:apps/manual:lib/sources.ts',
          dimension: 'code',
          workspace: '@gate/manual',
          kind: 'uncovered-file',
          subject: 'lib/sources.ts',
          title: '@gate/manual: lib/sources.ts has no test',
        },
      ]);
    });

    it('is no gap for a file its tests run as a process', () => {
      // Arrange
      const scripts = workspace('scripts', 'scripts', {
        code: measuredCode([
          { path: 'gate/run.mjs', covered: 0, total: 40, testedAsProcess: true },
        ]),
      });

      // Act
      const gaps = deriveGaps([scripts], {});

      // Assert
      expect(gaps).toEqual([]);
    });

    it('is still a gap for an uncovered file beside one tested as a process', () => {
      // Arrange
      const scripts = workspace('scripts', 'scripts', {
        code: measuredCode([
          { path: 'gate/run.mjs', covered: 0, total: 40, testedAsProcess: true },
          { path: 'gate/other.mjs', covered: 0, total: 9 },
        ]),
      });

      // Act
      const gaps = deriveGaps([scripts], {});

      // Assert
      expect(gaps.map((gap) => gap.id)).toEqual([
        'uncovered-file:scripts:gate/other.mjs',
      ]);
    });

    it('is no gap for a file under its floor but above zero', () => {
      // Arrange
      const manual = workspace('@gate/manual', 'apps/manual', {
        code: measuredCode([{ path: 'lib/sources.ts', covered: 1, total: 12 }]),
      });

      // Act
      const gaps = deriveGaps([manual], {});

      // Assert
      expect(gaps).toEqual([]);
    });

    it('is no gap for a file with no lines to cover', () => {
      // Arrange
      const manual = workspace('@gate/manual', 'apps/manual', {
        code: measuredCode([{ path: 'lib/types.ts', covered: 0, total: 0 }]),
      });

      // Act
      const gaps = deriveGaps([manual], {});

      // Assert
      expect(gaps).toEqual([]);
    });
  });

  describe('component-incomplete', () => {
    it('is one gap per story, naming everything it lacks', () => {
      // Arrange
      const blog = workspace('@gate/blog', 'apps/blog');
      const subjects = {
        'apps/blog': {
          ...NONE,
          incomplete: [
            { storyId: 'screens-blog-about--default', missing: ['tile'] as const },
          ],
        },
      };

      // Act
      const gaps = deriveGaps([blog], subjects);

      // Assert
      expect(gaps).toEqual([
        {
          id: 'component-incomplete:apps/blog:screens-blog-about--default',
          dimension: 'visual',
          workspace: '@gate/blog',
          kind: 'component-incomplete',
          subject: 'screens-blog-about--default',
          title: 'screens-blog-about--default: no tile',
        },
      ]);
    });

    it('joins several missing parts into one title', () => {
      // Arrange
      const ui = workspace('@gate/ui', 'packages/ui');
      const subjects = {
        'packages/ui': {
          ...NONE,
          incomplete: [
            { storyId: 'atoms-meter--full', missing: ['tile', 'baseline'] as const },
          ],
        },
      };

      // Act
      const [gap] = deriveGaps([ui], subjects);

      // Assert
      expect(gap?.title).toBe('atoms-meter--full: no tile, no baseline');
    });

    it('is no gap for a story with nothing missing', () => {
      // Arrange
      const ui = workspace('@gate/ui', 'packages/ui');
      const subjects = {
        'packages/ui': {
          ...NONE,
          incomplete: [{ storyId: 'atoms-badge--accent', missing: [] }],
        },
      };

      // Act
      const gaps = deriveGaps([ui], subjects);

      // Assert
      expect(gaps).toEqual([]);
    });
  });

  describe('story-missing', () => {
    it('is a gap for each component no story imports', () => {
      // Arrange
      const console_ = workspace('@gate/visual-diff-ui', 'apps/visual-diff-ui');
      const subjects = { 'apps/visual-diff-ui': { ...NONE, unstoried: ['JobRow'] } };

      // Act
      const gaps = deriveGaps([console_], subjects);

      // Assert
      expect(gaps).toEqual([
        {
          id: 'story-missing:apps/visual-diff-ui:JobRow',
          dimension: 'visual',
          workspace: '@gate/visual-diff-ui',
          kind: 'story-missing',
          subject: 'JobRow',
          title: '@gate/visual-diff-ui: JobRow has no story',
        },
      ]);
    });
  });

  describe('tile-mismatch', () => {
    const visual = (tileDistances: unknown[]) =>
      ({
        dimension: 'visual',
        state: 'measured',
        components: { total: 0, storied: 0, tiled: 0, baselined: 0 },
        tileDistances,
      }) as Workspace['dimensions']['visual'];

    it('is one gap per variant past the line, naming its distance and board', () => {
      // Arrange
      const ui = workspace('@gate/visual-diff-ui', 'apps/visual-diff-ui', {
        visual: visual([
          { key: 'screens__mobile__light__a--sample', board: '05-b-1', distance: 77.2 },
          { key: 'screens__mobile__light__b--sample', board: '05-b-1', distance: 50 },
          { key: 'screens__mobile__light__c--sample', board: '05-b-1', distance: 3.1 },
        ]),
      });

      // Act
      const gaps = deriveGaps([ui], { 'apps/visual-diff-ui': NONE });

      // Assert
      expect(gaps.map((g) => [g.id, g.title])).toEqual([
        [
          'tile-mismatch:apps/visual-diff-ui:screens__mobile__light__a--sample',
          'screens__mobile__light__a--sample: 77.2 % from its tile on 05-b-1',
        ],
      ]);
    });
  });

  describe('board-incomplete', () => {
    const visual = (boards: unknown[]) =>
      ({
        dimension: 'visual',
        state: 'measured',
        components: { total: 0, storied: 0, tiled: 0, baselined: 0 },
        boards,
      }) as Workspace['dimensions']['visual'];

    it('is one gap per board that fails a check, naming each check', () => {
      // Arrange
      const census = workspace('@gate/census', 'apps/census', {
        visual: visual([
          {
            stem: '05-screens-census-4',
            png: true,
            json: true,
            tiles: true,
            console: true,
            screens: true,
          },
          {
            stem: '05-screens-census-5',
            png: true,
            json: false,
            tiles: true,
            console: false,
            screens: true,
          },
        ]),
      });

      // Act
      const gaps = deriveGaps([census], { 'apps/census': NONE });

      // Assert
      expect(gaps.map((g) => [g.id, g.title])).toEqual([
        [
          'board-incomplete:apps/census:05-screens-census-5',
          '@gate/census: 05-screens-census-5 has no scale .json, is not in the console',
        ],
      ]);
    });

    it('is no gap for a check that does not apply', () => {
      // Arrange
      const census = workspace('@gate/census', 'apps/census', {
        visual: visual([
          {
            stem: 'x-census-pages',
            png: true,
            json: true,
            tiles: null,
            console: null,
            screens: null,
          },
        ]),
      });

      // Act & Assert
      expect(deriveGaps([census], { 'apps/census': NONE })).toEqual([]);
    });
  });

  describe('route-state-missing', () => {
    it('is one gap per state a route has neither own nor inherited', () => {
      // Arrange
      const blog = workspace('@gate/blog', 'apps/blog');
      const subjects = {
        'apps/blog': {
          ...NONE,
          routes: [
            {
              route: '/tag/[tag]',
              loading: 'none',
              error: 'inherited',
              notFound: 'none',
            },
          ] as const,
        },
      };

      // Act
      const gaps = deriveGaps([blog], subjects);

      // Assert
      expect(gaps.map((g) => [g.id, g.title])).toEqual([
        [
          'route-state-missing:apps/blog:/tag/[tag]:loading',
          '@gate/blog: /tag/[tag] has no loading state',
        ],
        [
          'route-state-missing:apps/blog:/tag/[tag]:not-found',
          '@gate/blog: /tag/[tag] has no not-found state',
        ],
      ]);
    });

    it('is no loading gap for a route the map exempts, but keeps its other gaps', () => {
      // Arrange
      const blog = workspace('@gate/blog', 'apps/blog');
      const subjects = {
        'apps/blog': {
          ...NONE,
          routes: [
            { route: '/blog/[slug]', loading: 'none', error: 'none', notFound: 'none' },
            {
              route: '/about',
              loading: 'none',
              error: 'inherited',
              notFound: 'inherited',
            },
          ] as const,
        },
      };
      const map = { ...FEATURE_MAP, noLoading: { 'apps/blog': ['/blog/[slug]'] } };

      // Act
      const gaps = deriveGaps([blog], subjects, map);

      // Assert
      expect(gaps.map((g) => g.id)).toEqual([
        'route-state-missing:apps/blog:/blog/[slug]:error',
        'route-state-missing:apps/blog:/blog/[slug]:not-found',
        'route-state-missing:apps/blog:/about:loading',
      ]);
    });

    it('still files the loading gap of a route another app exempts', () => {
      // Arrange
      const blog = workspace('@gate/blog', 'apps/blog');
      const subjects = {
        'apps/blog': {
          ...NONE,
          routes: [
            {
              route: '/blog',
              loading: 'none',
              error: 'inherited',
              notFound: 'inherited',
            },
          ] as const,
        },
      };
      const map = { ...FEATURE_MAP, noLoading: { 'apps/web': ['/blog'] } };

      // Act
      const gaps = deriveGaps([blog], subjects, map);

      // Assert
      expect(gaps.map((g) => g.id)).toEqual([
        'route-state-missing:apps/blog:/blog:loading',
      ]);
    });

    it('is no gap for a route that inherits every state', () => {
      // Arrange
      const blog = workspace('@gate/blog', 'apps/blog');
      const subjects = {
        'apps/blog': {
          ...NONE,
          routes: [
            { route: '/', loading: 'own', error: 'inherited', notFound: 'inherited' },
          ] as const,
        },
      };

      // Act
      const gaps = deriveGaps([blog], subjects);

      // Assert
      expect(gaps).toEqual([]);
    });
  });

  describe('app-unvisited', () => {
    it('is a gap for a deployed app no scenario visits', () => {
      // Arrange
      const manual = workspace('@gate/manual', 'apps/manual', {
        acceptance: acceptance(0),
      });

      // Act
      const gaps = deriveGaps([manual], {});

      // Assert
      expect(gaps).toEqual([
        {
          id: 'app-unvisited:apps/manual',
          dimension: 'acceptance',
          workspace: '@gate/manual',
          kind: 'app-unvisited',
          subject: 'apps/manual',
          title: '@gate/manual: no acceptance scenario',
        },
      ]);
    });

    it('is no gap for a workspace that is not a deployed app', () => {
      // Arrange
      const e2e = workspace('@gate/e2e', 'apps/e2e', { acceptance: acceptance(0) });

      // Act
      const gaps = deriveGaps([e2e], {});

      // Assert
      expect(gaps).toEqual([]);
    });

    it('is no gap for an app at least one scenario visits', () => {
      // Arrange
      const blog = workspace('@gate/blog', 'apps/blog', { acceptance: acceptance(27) });

      // Act
      const gaps = deriveGaps([blog], {});

      // Assert
      expect(gaps).toEqual([]);
    });
  });

  describe('acceptance left to the parent', () => {
    const storybook = (notRun?: { file: string; scenarios: string[] }[]) =>
      workspace('@child/storybook', 'apps/storybook', {
        acceptance: { ...acceptance(0), ...(notRun && { notRun }) },
      });

    it('is no app-unvisited gap for a path the parent’s scenario holds', () => {
      // Arrange
      const app = storybook();

      // Act
      const gaps = deriveGaps([app], {}, FEATURE_MAP, undefined, ['apps/storybook']);

      // Assert
      expect(gaps).toEqual([]);
    });

    it('still opens the gap for another app with no scenario', () => {
      // Arrange
      const manual = workspace('@child/manual', 'apps/manual', {
        acceptance: acceptance(0),
      });

      // Act
      const gaps = deriveGaps([storybook(), manual], {}, FEATURE_MAP, undefined, [
        'apps/storybook',
      ]);

      // Assert
      expect(gaps.map((g) => g.id)).toEqual(['app-unvisited:apps/manual']);
    });

    it('still files a scenario no lane runs', () => {
      // Arrange
      const app = storybook([
        { file: 'acceptance/storybook.feature', scenarios: ['A theme by address'] },
      ]);

      // Act
      const gaps = deriveGaps([app], {}, FEATURE_MAP, undefined, ['apps/storybook']);

      // Assert
      expect(gaps.map((g) => g.kind)).toEqual(['scenario-not-run']);
    });

    it('derives the gap as before without the argument', () => {
      // Arrange
      const app = storybook();

      // Act
      const gaps = deriveGaps([app], {});

      // Assert
      expect(gaps.map((g) => g.id)).toEqual(['app-unvisited:apps/storybook']);
    });
  });

  describe('not-applicable and Health', () => {
    it('never yields a gap from a not-applicable dimension', () => {
      // Arrange
      const tsconfig = workspace('@gate/tsconfig', 'packages/tsconfig');

      // Act
      const gaps = deriveGaps([tsconfig], {});

      // Assert
      expect(gaps).toEqual([]);
    });

    it('never yields a gap from Health, however low', () => {
      // Arrange
      const scripts = workspace('scripts/', 'scripts', {
        health: {
          dimension: 'health',
          state: 'measured',
          score: 12,
          grade: 'F',
          overCeiling: 3,
          deadFiles: 4,
          deadExports: 9,
          refactorTargets: 5,
        },
      });

      // Act
      const gaps = deriveGaps([scripts], {});

      // Assert
      expect(gaps).toEqual([]);
    });
  });

  it('yields unique ids across every kind and workspace', () => {
    // Arrange
    const blog = workspace('@gate/blog', 'apps/blog', {
      code: { dimension: 'code', state: 'unmeasured', reason: 'No coverage block' },
      acceptance: acceptance(0),
    });
    const manual = workspace('@gate/manual', 'apps/manual', {
      acceptance: acceptance(0),
    });
    const subjects = {
      'apps/blog': {
        incomplete: [
          { storyId: 'screens-blog-home--latest', missing: ['tile'] as const },
        ],
        unstoried: ['PostCard'],
        routes: [
          { route: '/', loading: 'none', error: 'none', notFound: 'none' },
        ] as const,
      },
    };

    // Act
    const ids = deriveGaps([blog, manual], subjects).map((g) => g.id);

    // Assert
    expect(new Set(ids).size).toBe(ids.length);
  });
});

/** The lists the audit kinds read, each empty; a test fills the one it needs. */
function reports(
  fill: Partial<{
    findings: HealthReports['complexity']['findings'];
    unusedFiles: string[];
    dependencies: HealthReports['dead']['unused_dependencies'];
    devDependencies: HealthReports['dead']['unused_dev_dependencies'];
    cycles: string[][];
    clones: HealthReports['dupesMild']['clone_groups'];
  }> = {},
): HealthReports {
  return {
    complexity: { findings: fill.findings ?? [] },
    dead: {
      unused_files: (fill.unusedFiles ?? []).map((path) => ({ path })),
      unused_dependencies: fill.dependencies ?? [],
      unused_dev_dependencies: fill.devDependencies ?? [],
      unused_optional_dependencies: [],
      circular_dependencies: (fill.cycles ?? []).map((files) => ({ files })),
    },
    dupesMild: { clone_groups: fill.clones ?? [] },
  };
}

const NO_APPS = { apps: {}, features: {}, localFeatures: [] };
const WEB_APP = { apps: { web: 'apps/web' }, features: {}, localFeatures: [] };
const web = () => workspace('web', 'apps/web');
const audited = (fill: Parameters<typeof reports>[0], suite = true) => ({
  level: 1,
  reports: reports(fill),
  suite,
});

describe('deriveGaps in an audit', () => {
  describe('over-ceiling', () => {
    it('is one gap per function over cognitive 20, by its file and name', () => {
      // Arrange
      const findings = [
        { path: 'apps/web/src/app/page.tsx', name: 'Page', line: 4, cognitive: 34 },
        { path: 'apps/web/src/lib/ok.ts', name: 'ok', line: 1, cognitive: 20 },
      ];

      // Act
      const gaps = deriveGaps([web()], {}, NO_APPS, audited({ findings }));

      // Assert
      expect(gaps).toEqual([
        {
          id: 'over-ceiling:apps/web:src/app/page.tsx:Page',
          dimension: 'health',
          workspace: 'web',
          kind: 'over-ceiling',
          subject: 'src/app/page.tsx:Page',
          title: 'web: src/app/page.tsx Page is over the complexity ceiling (34)',
        },
      ]);
    });

    it('keeps two functions of one name in one file apart by their ids', () => {
      // Arrange
      const findings = [
        { path: 'apps/web/a.ts', name: '<arrow>', line: 4, cognitive: 21 },
        { path: 'apps/web/a.ts', name: '<arrow>', line: 40, cognitive: 25 },
      ];

      // Act
      const gaps = deriveGaps([web()], {}, NO_APPS, audited({ findings }));

      // Assert
      expect(gaps.map((g) => g.id)).toEqual([
        'over-ceiling:apps/web:a.ts:<arrow>',
        'over-ceiling:apps/web:a.ts:<arrow>#2',
      ]);
      expect(gaps.map((g) => g.subject)).toEqual(['a.ts:<arrow>', 'a.ts:<arrow>']);
    });
  });

  describe('dead-file', () => {
    it('is a gap for each file nothing imports', () => {
      // Arrange & Act
      const gaps = deriveGaps(
        [web()],
        {},
        NO_APPS,
        audited({ unusedFiles: ['apps/web/src/lib/old.ts'] }),
      );

      // Assert
      expect(gaps).toEqual([
        {
          id: 'dead-file:apps/web:src/lib/old.ts',
          dimension: 'health',
          workspace: 'web',
          kind: 'dead-file',
          subject: 'src/lib/old.ts',
          title: 'web: src/lib/old.ts is never imported',
        },
      ]);
    });
  });

  describe('unused-dependency', () => {
    it('is a gap for each dependency declared and never imported, dev ones too', () => {
      // Arrange
      const fill = {
        dependencies: [{ package_name: 'lodash', path: 'apps/web/package.json' }],
        devDependencies: [{ package_name: 'left-pad', path: 'apps/web/package.json' }],
      };

      // Act
      const gaps = deriveGaps([web()], {}, NO_APPS, audited(fill));

      // Assert
      expect(gaps).toEqual([
        {
          id: 'unused-dependency:apps/web:package.json:lodash',
          dimension: 'health',
          workspace: 'web',
          kind: 'unused-dependency',
          subject: 'package.json:lodash',
          title: 'web: lodash is declared and never imported',
        },
        {
          id: 'unused-dependency:apps/web:package.json:left-pad',
          dimension: 'health',
          workspace: 'web',
          kind: 'unused-dependency',
          subject: 'package.json:left-pad',
          title: 'web: left-pad is declared and never imported',
        },
      ]);
    });
  });

  describe('duplicate-block', () => {
    it('is one gap per clone group, at its first instance', () => {
      // Arrange
      const clones = [
        {
          line_count: 41,
          instances: [
            { file: 'apps/web/src/b.ts', start_line: 3 },
            { file: 'apps/web/src/a.ts', start_line: 10 },
            { file: 'apps/web/src/c.ts', start_line: 7 },
          ],
        },
      ];

      // Act
      const gaps = deriveGaps([web()], {}, NO_APPS, audited({ clones }));

      // Assert
      expect(gaps).toEqual([
        {
          id: 'duplicate-block:apps/web:src/a.ts:10',
          dimension: 'health',
          workspace: 'web',
          kind: 'duplicate-block',
          subject: 'src/a.ts:10',
          title: 'web: 3 copies of 41 lines, first at src/a.ts:10',
        },
      ]);
    });

    it('keeps two groups that start at one line apart by their ids', () => {
      // Arrange
      const instances = [
        { file: 'apps/web/fonts.css', start_line: 77 },
        { file: 'apps/web/fonts.css', start_line: 88 },
      ];
      const clones = [
        { line_count: 5, instances },
        { line_count: 10, instances },
      ];

      // Act
      const ids = deriveGaps([web()], {}, NO_APPS, audited({ clones })).map((g) => g.id);

      // Assert
      expect(ids).toEqual([
        'duplicate-block:apps/web:fonts.css:77',
        'duplicate-block:apps/web:fonts.css:77#2',
      ]);
    });
  });

  describe('cycle', () => {
    it('is one gap per import cycle, read from its lexically smallest file', () => {
      // Arrange
      const cycles = [['apps/web/src/c.ts', 'apps/web/src/a.ts', 'apps/web/src/b.ts']];

      // Act
      const gaps = deriveGaps([web()], {}, NO_APPS, audited({ cycles }));

      // Assert
      expect(gaps).toEqual([
        {
          id: 'cycle:apps/web:src/a.ts>src/b.ts>src/c.ts',
          dimension: 'health',
          workspace: 'web',
          kind: 'cycle',
          subject: 'src/a.ts>src/b.ts>src/c.ts',
          title: 'web: import cycle src/a.ts > src/b.ts > src/c.ts',
        },
      ]);
    });
  });

  describe('acceptance-missing', () => {
    it('is a gap for each deployed app when the repository has no acceptance suite', () => {
      // Arrange
      const docs = workspace('docs', 'apps/docs');

      // Act
      const gaps = deriveGaps([web(), docs], {}, WEB_APP, audited({}, false));

      // Assert
      expect(gaps).toEqual([
        {
          id: 'acceptance-missing:apps/web',
          dimension: 'acceptance',
          workspace: 'web',
          kind: 'acceptance-missing',
          subject: 'apps/web',
          title: 'web: no acceptance suite',
        },
      ]);
    });

    it('is no gap when the repository has an acceptance suite', () => {
      // Arrange & Act
      const gaps = deriveGaps([web()], {}, WEB_APP, audited({}, true));

      // Assert
      expect(gaps).toEqual([]);
    });
  });

  describe('which workspace a finding is filed under', () => {
    it('is the one with the longest path holding it, the root holding the rest', () => {
      // Arrange
      const root = workspace('landing', '.');
      const unusedFiles = ['apps/web/old.ts', 'scripts/old.mjs'];

      // Act
      const gaps = deriveGaps([root, web()], {}, NO_APPS, audited({ unusedFiles }));

      // Assert
      expect(gaps.map((g) => [g.workspace, g.subject])).toEqual([
        ['landing', 'scripts/old.mjs'],
        ['web', 'old.ts'],
      ]);
    });

    it('names a cycle’s file in another workspace by its path in the repository', () => {
      // Arrange
      const cycles = [['apps/web/a.ts', 'packages/ui/b.ts']];
      const ui = workspace('ui', 'packages/ui');

      // Act
      const gaps = deriveGaps([web(), ui], {}, NO_APPS, audited({ cycles }));

      // Assert
      expect(gaps.map((g) => [g.workspace, g.title])).toEqual([
        ['web', 'web: import cycle a.ts > packages/ui/b.ts'],
      ]);
    });

    it('is none for a finding outside every workspace', () => {
      // Arrange & Act
      const gaps = deriveGaps(
        [web()],
        {},
        NO_APPS,
        audited({ unusedFiles: ['scripts/old.mjs'] }),
      );

      // Assert
      expect(gaps).toEqual([]);
    });
  });

  it('files Code, Visual, Acceptance, then Health within a workspace', () => {
    // Arrange
    const app = workspace('web', 'apps/web', {
      code: { dimension: 'code', state: 'unmeasured', reason: 'Level 1 runs no tests' },
    });

    // Act
    const kinds = deriveGaps(
      [app],
      {},
      WEB_APP,
      audited({ unusedFiles: ['apps/web/old.ts'] }, false),
    ).map((g) => g.kind);

    // Assert
    expect(kinds).toEqual(['unmeasured-workspace', 'acceptance-missing', 'dead-file']);
  });

  it('derives the same ids twice from the same input', () => {
    // Arrange
    const fill = {
      findings: [{ path: 'apps/web/a.ts', name: '<arrow>', line: 4, cognitive: 21 }],
      unusedFiles: ['apps/web/old.ts'],
      cycles: [['apps/web/b.ts', 'apps/web/a.ts']],
      clones: [{ line_count: 9, instances: [{ file: 'apps/web/a.ts', start_line: 1 }] }],
    };

    // Act
    const first = deriveGaps([web()], {}, WEB_APP, audited(fill, false));
    const second = deriveGaps([web()], {}, WEB_APP, audited(fill, false));

    // Assert
    expect(second.map((g) => g.id)).toEqual(first.map((g) => g.id));
  });

  it('derives no audit kind without a level, however much fallow found', () => {
    // Arrange
    const fill = {
      findings: [{ path: 'apps/web/a.ts', name: 'a', line: 4, cognitive: 50 }],
      unusedFiles: ['apps/web/old.ts'],
      dependencies: [{ package_name: 'lodash', path: 'apps/web/package.json' }],
      cycles: [['apps/web/b.ts', 'apps/web/a.ts']],
      clones: [{ line_count: 9, instances: [{ file: 'apps/web/a.ts', start_line: 1 }] }],
    };

    // Act
    const gaps = deriveGaps([web()], {}, WEB_APP, {
      level: undefined,
      reports: reports(fill),
      suite: false,
    });

    // Assert
    expect(gaps).toEqual([]);
  });
});
