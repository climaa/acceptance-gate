import path from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';

/**
 * `pnpm census:measure`: the script that spawns every suite, fallow and a
 * Storybook build, reads what they leave behind, and writes measurement.json and
 * history.json. Everything it decides lives in `lib/`, which has its own tests;
 * what is left here is the wiring: which command runs where with which flags,
 * which file is read into which dimension, when it refuses, and that it writes
 * nothing when a file fails validation.
 *
 * So the disk (`node:fs`), git and the spawned tools (`node:child_process`) are
 * an in-memory repository, and every `lib/` module is a stand-in that returns a
 * marker the assertions can trace. Nothing is spawned and nothing is written.
 */
const { fake, libs } = vi.hoisted(() => {
  /** Absolute path → contents. A directory exists when some file sits under it. */
  const files = new Map<string, string>();
  return {
    fake: {
      files,
      /** What it deleted, so a stand-in build can put it back. */
      removed: new Map<string, string>(),
      /** What it wrote into the workspace: the two committed files, never its `.census/` scratch. */
      written: new Map<string, string>(),
      git: {
        dirty: '',
        listed: {} as Record<string, string[]>,
        origin: 'git@github.com:climaa/landing-lab.git' as string | null,
      },
      /** Per-command overrides: `spawnSync` answers through this. */
      spawn: vi.fn(),
      /** The state the app visual stand-in reports; `measured` lets tile rows attach. */
      visualState: 'app',
    },
    libs: {
      testedAsProcess: vi.fn((_texts: string[], _code: string[]) => new Set<string>()),
      unmappedFeatures: vi.fn((_names: string[], _map?: unknown): string[] => []),
      readConfig: vi.fn(
        (
          value: unknown,
          _checkout: {
            has: (p: string) => boolean;
            featureNames: string[];
            routes: (workspace: string) => readonly string[];
            tracks: (path: string) => boolean;
          },
        ): { config?: unknown; problems?: string[] } => ({ config: value }),
      ),
      /** The stand-in configs are cut down, so each reads as complete unless a test says otherwise. */
      statesEveryField: vi.fn((_value: unknown): boolean => true),
      configProblems: vi.fn(
        (_config: unknown, _checkout: unknown, _opts: unknown): string[] => [],
      ),
      validateMeasurement: vi.fn((_m: unknown, _map?: unknown): string[] => []),
      validateHistory: vi.fn((_h: unknown): string[] => []),
      historyPoint: vi.fn((_m: unknown, extra: unknown, _map?: unknown) => ({
        point: extra,
      })),
      withPoint: vi.fn((history: { points: unknown[] } | undefined, point: unknown) => ({
        points: [...(history?.points ?? []), point],
      })),
      testPrerequisites: vi.fn((_dry: unknown, _name: string): string[] => []),
      decodePng: vi.fn((bytes: string) => ({ decoded: bytes })),
      cropToDesignPixels: vi.fn((board: unknown, rect: unknown, scale: number) => ({
        board,
        rect,
        scale,
      })),
      tileDistance: vi.fn((_tile: unknown, _shot: unknown) => ({
        distance: 0.6,
        sizeDelta: null as string | null,
      })),
      repositoryHealth: vi.fn((_reports: { health: { targets?: unknown[] } }) => ({
        score: 90,
      })),
      codeValue: vi.fn((_summary: unknown, _dir: string, opts: unknown) => ({
        dimension: 'code',
        state: 'measured',
        opts,
      })),
      deriveGaps: vi.fn((..._args: unknown[]) => [{ id: 'the-gap' }]),
      /** The suite's run for its visits: every route it is asked about is opened. */
      routeVisitsStage: vi.fn(({ routes }: { routes: Record<string, string[]> }) =>
        Object.fromEntries(
          Object.entries(routes).map(([app, visited]) => [
            app,
            { state: 'measured', visited, unvisited: [] },
          ]),
        ),
      ),
    },
  };
});

/** Its key is made of the measurer's own files, which this disk does not have. */
vi.mock(import('../scripts/layout-shift/reuse.mjs'), async (original) => ({
  ...(await original()),
  readingKey: () => 'key',
}));

vi.mock('../scripts/route-visits-stage.mjs', () => ({
  routeVisitsStage: libs.routeVisitsStage,
}));

vi.mock('node:fs', () => {
  const under = (dir: string) =>
    [...fake.files.keys()].filter((k) => k.startsWith(`${dir}/`));
  return {
    existsSync: (p: string) => fake.files.has(p) || under(p).length > 0,
    readFileSync: (p: string) => {
      const text = fake.files.get(p);
      if (text === undefined) throw new Error(`ENOENT: ${p}`);
      return text;
    },
    readdirSync: (p: string) => under(p).map((k) => k.slice(p.length + 1)),
    realpathSync: (p: string) => p,
    rmSync: (p: string) =>
      under(p).forEach((k) => {
        fake.removed.set(k, fake.files.get(k)!);
        fake.files.delete(k);
      }),
    mkdirSync: () => undefined,
    writeFileSync: (p: string, text: string) => {
      fake.files.set(p, text);
      if (p.includes('/apps/census/')) fake.written.set(p, text);
    },
  };
});

vi.mock('node:child_process', () => ({
  execFileSync: (_cmd: string, args: string[]) => {
    if (args[0] === 'rev-parse') return 'abc1234def\n';
    if (args[0] === 'status') return fake.git.dirty;
    if (args[0] === 'remote') {
      if (fake.git.origin === null) throw new Error('no origin');
      return `${fake.git.origin}\n`;
    }
    const asked = args.slice(args.indexOf('--') + 1);
    return asked.flatMap((p) => fake.git.listed[p] ?? []).join('\n');
  },
  spawnSync: (...call: unknown[]) => fake.spawn(...call),
}));

/** What this repository says about itself, cut down to what the wiring reads. */
const HOME_CONFIG = {
  repo: 'climaa/acceptance-gate',
  storybook: 'apps/storybook',
  sharedVitestConfig: 'vitest.sandcastle.config.mts',
  pseudoWorkspaces: [{ name: 'scripts/', path: 'scripts' }],
};

vi.mock('../lib/config.ts', () => ({
  CHECKOUT_CONFIG: 'census.config.json',
  DEFAULT_CONFIG: {
    repo: 'climaa/acceptance-gate',
    storybook: 'apps/storybook',
    sharedVitestConfig: 'vitest.sandcastle.config.mts',
    pseudoWorkspaces: [{ name: 'scripts/', path: 'scripts' }],
  },
  readConfig: libs.readConfig,
  statesEveryField: libs.statesEveryField,
  parseOverrides: (value: unknown) => ({ overrides: value }),
  configProblems: libs.configProblems,
}));
vi.mock('../lib/assemble.ts', () => ({
  categoryOf: (p: string) => (p.startsWith('apps/') ? 'apps' : 'other'),
  gapCounts: () => ({ 'uncovered-file': 1 }),
  measurementDiff: () => ({
    opened: ['opened-gap'],
    closed: ['closed-gap'],
    notConfirmed: ['waiting-gap'],
    notMeasured: ['dropped-gap'],
  }),
  historyPoint: libs.historyPoint,
  withPoint: libs.withPoint,
}));
vi.mock('../lib/collect/acceptance.ts', () => ({
  acceptanceValues: (counts: Record<string, number>, _map: unknown, notRun: unknown) => {
    Object.assign(fake, { featureCounts: counts, notRun });
    return { 'apps/census': { dimension: 'acceptance', state: 'measured' } };
  },
  // A feature's text is its scenario count here, and no scenario has a tag.
  scenariosOf: (source: string) =>
    Array.from({ length: Number(source) }, (_, i) => ({
      name: `scenario ${i + 1}`,
      tags: [],
    })),
}));
vi.mock('../lib/collect/code.ts', async (importOriginal) => ({
  // Discovery reads every manifest through it: a discovered config needs the real one.
  code: (await importOriginal<typeof import('../lib/collect/code.ts')>()).code,
  codeValue: libs.codeValue,
  measuresCoverage: (path: string, read: (path: string) => string) =>
    read(path).includes('coverage'),
  linesFloor: (source: string) => (source.includes('floor') ? 70 : undefined),
}));
vi.mock('../lib/collect/health.ts', () => ({
  fileFacts: () => ({ facts: true }),
  repositoryHealth: libs.repositoryHealth,
  workspaceHealth: () => ({ dimension: 'health' }),
}));
vi.mock('../lib/collect/prerequisites.ts', () => ({
  testPrerequisites: libs.testPrerequisites,
}));
vi.mock('../lib/collect/process.ts', () => ({
  inWorkspace: () => ['as-process'],
  testedAsProcess: libs.testedAsProcess,
}));
vi.mock('../lib/collect/routes.ts', () => ({
  routeStates: (files: string[]) => (files.includes('page.tsx') ? [{ route: '/' }] : []),
  routeSummary: () => ({ routes: 1 }),
  pagesRouteStates: () => [],
  expoRouteStates: () => [],
  errorSummary: () => ({ routes: 0 }),
  exportsErrorBoundary: () => false,
}));
vi.mock('../lib/collect/page-metadata.ts', () => ({
  pageMetadata: (files: string[], read: (file: string) => string, at: string) =>
    files.includes('page.tsx') ? { at, source: read('page.tsx') } : undefined,
}));
vi.mock('../lib/collect/visual.ts', () => ({
  appComponents: () => [],
  appModules: () => [],
  appVisual: (wsPath: string, inputs: { routes?: unknown }) => ({
    value: {
      dimension: 'visual',
      state: fake.visualState,
      wsPath,
      routes: inputs.routes ?? null,
    },
    unstoried: ['Card'],
  }),
  indexDocs: () => new Set(),
  indexStories: (index: { stories: unknown[] }) => index.stories,
  shotsOf: () => new Map(),
  storyIdsOf: (keys: string[]) => new Set(keys),
  storyImports: () => [],
  storyParts: () => [],
  UI_PACKAGES: ['packages/ui', 'packages/ui-extend'],
  uiVisual: () => ({ value: { dimension: 'visual', state: 'ui' }, unstoried: [] }),
}));
vi.mock('@gate/visual-diff/tile', () => ({
  decodePng: libs.decodePng,
  cropToDesignPixels: libs.cropToDesignPixels,
  tileDistance: libs.tileDistance,
}));
vi.mock('../lib/features.ts', async (original) => ({
  noStoryField: (await original<typeof import('../lib/features.ts')>()).noStoryField,
  featureName: (file: string) => path.basename(file, '.feature'),
  unmappedFeatures: libs.unmappedFeatures,
}));
vi.mock('../lib/gaps.ts', () => ({ deriveGaps: libs.deriveGaps }));
vi.mock('../lib/validate.ts', () => ({
  validateMeasurement: libs.validateMeasurement,
  validateHistory: libs.validateHistory,
}));

const SCRIPT = '../scripts/measure.mjs';
const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const at = (p: string) => path.join(ROOT, p);
const OUT = at('.census');
const MEASUREMENT = at('apps/census/measurement.json');
const HISTORY = at('apps/census/history.json');

type Workspace = { path: string; dimensions: Record<string, { state: string }> };
type Measurement = {
  commit: string;
  tools: Record<string, string>;
  pyramid: Record<string, number | Record<string, number>>;
  health: { acceptedCouplings?: unknown };
  workspaces: Workspace[];
  gaps: unknown[];
};

/** What `fallow … --format json` prints: one report shape answers every call. */
const FALLOW_REPORT = {
  file_scores: [],
  hotspots: [],
  coverage_gaps: { files: [] },
  clone_groups: [],
  unused_dependencies: [],
  unused_dev_dependencies: [],
  unused_optional_dependencies: [],
  unused_files: [],
  unused_exports: [],
  unused_types: [],
  unlisted_dependencies: [],
  circular_dependencies: [],
  groups: [{ key: 'apps', health_score: { score: 80, grade: 'B', penalties: {} } }],
  findings: [
    { path: 'apps/census/lib/a.ts', cognitive: 25 },
    { path: 'apps/census/lib/a.ts', cognitive: 5 },
  ],
  vital_signs: { duplication_pct: 1.5 },
};

/** This repository's own serve entries, as `serve.json` holds them. */
const SERVE = { 'apps/census': { url: 'https://census.example.com' } };

/**
 * A small repository: census (measured, with an app route), storybook (no vitest
 * config), e2e (a config with no coverage block), an empty app, packages/ui
 * (whose coverage run writes no summary) and the shared-config `scripts/`.
 */
function seedRepository(base = ROOT) {
  const at = (p: string) => path.join(base, p);
  const json = (p: string, value: unknown) =>
    fake.files.set(at(p), JSON.stringify(value));
  // Census is a Next.js app: its framework picks the collector that reads its routes.
  json('apps/census/package.json', {
    name: '@gate/census',
    dependencies: { next: '16' },
  });
  for (const name of ['storybook', 'e2e', 'blank'])
    json(`apps/${name}/package.json`, { name: `@gate/${name}` });
  json('packages/ui/package.json', { name: '@gate/ui' });
  fake.files.set(at('apps/census/vitest.config.mts'), 'coverage');
  fake.files.set(at('apps/e2e/vitest.config.ts'), 'no block');
  fake.files.set(at('packages/ui/vitest.config.mts'), 'coverage');
  fake.files.set(at('vitest.sandcastle.config.mts'), 'coverage floor');
  json('apps/census/node_modules/vitest/package.json', { version: '5.0.5' });
  json('apps/storybook/node_modules/storybook/package.json', { version: '10.0.0' });
  json('apps/storybook/storybook-static/index.json', { stories: [] });
  json('designs/exports/census.tiles.json', { tiles: { 'census--home': {} } });
  json('apps/census/measurement.json', { gaps: [] });
  json('apps/census/serve.json', SERVE);
  fake.files.set(at('apps/e2e/features/acceptance/census.feature'), '2');
  fake.files.set(at('apps/e2e/features/smoke.feature'), '5');
  for (const file of [
    'apps/census/app/page.tsx',
    'apps/census/components/Frame.tsx',
    'apps/census/lib/a.ts',
    'apps/census/app/_screens/home.stories.tsx',
    'apps/e2e/steps.ts',
    'apps/e2e/support/Fixture.tsx',
  ])
    fake.files.set(at(file), '');

  fake.git.listed = {
    'apps/*/package.json': [
      'apps/census/package.json',
      'apps/storybook/package.json',
      'apps/e2e/package.json',
      'apps/blank/package.json',
    ],
    'packages/*/package.json': ['packages/ui/package.json'],
    '.': ['apps/census/lib/a.ts', 'README.md'],
    'apps/e2e/features/**/*.feature': [
      'apps/e2e/features/acceptance/census.feature',
      'apps/e2e/features/smoke.feature',
    ],
    'designs/exports/*.tiles.json': ['designs/exports/census.tiles.json'],
    'packages/visual-diff/__baselines__': [
      'packages/visual-diff/__baselines__/census--home.png',
      'packages/visual-diff/__baselines__/README.md',
    ],
    '*.stories.tsx': ['apps/census/app/_screens/home.stories.tsx'],
    'apps/census': [
      'apps/census/app/page.tsx',
      'apps/census/components/Frame.tsx',
      'apps/census/lib/a.ts',
      'apps/census/vitest.config.mts',
    ],
    'apps/census/app': ['apps/census/app/page.tsx'],
    'apps/storybook': ['apps/storybook/main.ts'],
    'apps/e2e': ['apps/e2e/steps.ts', 'apps/e2e/support/Fixture.tsx'],
    'packages/ui': ['packages/ui/src/Button.tsx'],
    scripts: ['scripts/gate.mjs'],
  };
}

/** What `turbo run test --dry=json` prints; the stand-in for the lib reads it. */
const DRY_RUN = JSON.stringify({ tasks: ['the-dry-run'] });

const flag = (args: string[], name: string) =>
  args.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1);

/** What every stand-in vitest run reports; a test may swap it. */
const TOTAL_ONLY: object = { numTotalTests: 3 };
let suiteReport: object = TOTAL_ONLY;

/** A build puts back what the layout shift stage removed, as Turbo does from its cache. */
function restoreStorybook(args: string[]) {
  if (args[1] !== 'run' || args[2] !== 'build') return;
  for (const [file, text] of fake.removed)
    if (file.includes('/storybook-static/')) fake.files.set(file, text);
}

/** The tools as they behave on a green tree: vitest leaves its reports, fallow prints JSON. */
function spawnTools(
  command: string,
  args: string[],
  opts: { cwd: string; env: Record<string, string> },
) {
  if (command === 'npx' || args[1] === 'fallow')
    return { status: 1, stdout: JSON.stringify(FALLOW_REPORT), stderr: '' };
  restoreStorybook(args);
  if (args[1] === 'turbo')
    return { status: 0, stdout: args.includes('--dry=json') ? DRY_RUN : '', stderr: '' };
  if (args[0] !== 'exec') return { status: 0, stdout: '', stderr: '' };
  fake.files.set(flag(args, '--outputFile')!, JSON.stringify(suiteReport));
  const reports = flag(args, '--coverage.reportsDirectory');
  if (reports) {
    fake.files.set(
      path.join(reports, 'coverage-final.json'),
      JSON.stringify({ [reports]: {} }),
    );
    if (!opts.cwd.endsWith('packages/ui'))
      fake.files.set(path.join(reports, 'coverage-summary.json'), '{}');
  }
  // Where the script told the suite's child processes to leave their V8 coverage.
  const children = opts.env.NODE_V8_COVERAGE ?? '';
  fake.files.set(path.join(children, `${path.basename(opts.cwd)}.json`), 'v8');
  fake.files.set(path.join(children, 'notes.txt'), 'not coverage');
  return { status: 0, stdout: '', stderr: '' };
}

async function measure(): Promise<void> {
  const { main } = (await import(SCRIPT)) as { main: () => void };
  main();
}

const written = () => JSON.parse(fake.written.get(MEASUREMENT)!) as Measurement;
const dimension = (name: string) =>
  Object.fromEntries(written().workspaces.map((ws) => [ws.path, ws.dimensions[name]]));
const turboRuns = () =>
  fake.spawn.mock.calls
    .filter(([command, args]) => command === 'pnpm' && args[1] === 'turbo')
    .map(([, args]) => (args as string[]).join(' '));
const vitestRuns = () =>
  fake.spawn.mock.calls.filter(
    ([command, args]) => command === 'pnpm' && args[1] === 'vitest',
  );

describe('census:measure', () => {
  const argv = process.argv;
  let exit: MockInstance<typeof process.exit>;
  let stderr: MockInstance<typeof process.stderr.write>;
  const logged = () => stderr.mock.calls.map(([line]) => String(line)).join('');

  beforeEach(() => {
    fake.files.clear();
    fake.written.clear();
    fake.removed.clear();
    fake.git.dirty = '';
    fake.visualState = 'app';
    suiteReport = TOTAL_ONLY;
    fake.spawn.mockReset().mockImplementation(spawnTools);
    Object.values(libs).forEach((fn) => fn.mockClear());
    seedRepository();
    process.argv = [argv[0]!, 'vitest'];
    exit = vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
  });

  describe('importing it', () => {
    it('runs nothing', async () => {
      // Act
      await import(SCRIPT);

      // Assert
      expect(fake.spawn).not.toHaveBeenCalled();
      expect(fake.written.size).toBe(0);
    });
  });

  describe('tile distances', () => {
    /** Two of census's variants drawn on the census board, and one of another workspace's. */
    function seedTiles() {
      const SHOTS = 'packages/visual-diff/__baselines__';
      fake.files.set(at('designs/exports/census.png'), 'BOARD');
      fake.files.set(
        at('designs/exports/census.tiles.json'),
        JSON.stringify({
          scale: 2,
          tiles: {
            'screens__desktop__light__census--home': [0, 0, 20, 20],
            'screens__mobile__light__census--home': [20, 0, 10, 20],
            'atoms__desktop__light__ui-button--primary': [40, 0, 10, 10],
          },
        }),
      );
      fake.files.set(
        at('apps/storybook/storybook-static/index.json'),
        JSON.stringify({
          stories: [
            { id: 'census--home', file: 'apps/census/app/_screens/home.stories.tsx' },
            { id: 'ui-button--primary', file: 'packages/ui/src/Button.stories.tsx' },
          ],
        }),
      );
      const keys = [
        'screens__desktop__light__census--home',
        'screens__mobile__light__census--home',
        'atoms__desktop__light__ui-button--primary',
      ];
      for (const key of keys) fake.files.set(at(`${SHOTS}/${key}.png`), `SHOT ${key}`);
      fake.git.listed[SHOTS] = keys.map((key) => `${SHOTS}/${key}.png`);
      fake.visualState = 'measured';
    }

    it('scores every baselined variant against its tile, decoding each board once', async () => {
      // Arrange
      seedTiles();

      // Act
      await measure();

      // Assert
      expect(
        libs.decodePng.mock.calls.filter(([bytes]) => bytes === 'BOARD'),
      ).toHaveLength(1);
      expect(libs.cropToDesignPixels).toHaveBeenCalledWith(
        { decoded: 'BOARD' },
        [0, 0, 20, 20],
        2,
      );
      expect(libs.tileDistance).toHaveBeenCalledTimes(3);
    });

    it("records a workspace's own variants, in percent, and no other's", async () => {
      // Arrange
      seedTiles();

      // Act
      await measure();

      // Assert
      const visual = dimension('visual')['apps/census'] as unknown as {
        tileDistances: unknown;
      };
      expect(visual.tileDistances).toEqual([
        { key: 'screens__desktop__light__census--home', board: 'census', distance: 60 },
        { key: 'screens__mobile__light__census--home', board: 'census', distance: 60 },
      ]);
    });

    it('scores nothing on a board with a tile map but no export', async () => {
      // Arrange
      seedTiles();
      fake.files.delete(at('designs/exports/census.png'));

      // Act
      await measure();

      // Assert
      expect(libs.tileDistance).not.toHaveBeenCalled();
    });
  });

  describe('on a clean tree', () => {
    it('writes both files, the measurement naming HEAD and the tools it ran', async () => {
      // Act
      await measure();

      // Assert
      expect([...fake.written.keys()]).toEqual([MEASUREMENT, HISTORY]);
      expect(written()).toMatchObject({
        commit: 'abc1234def',
        tools: { vitest: '5.0.5', fallow: '3.36.0', storybook: '10.0.0' },
        health: { score: 90 },
        gaps: [{ id: 'the-gap' }],
      });
      expect(fake.written.get(MEASUREMENT)!.endsWith('}\n')).toBe(true);
    });

    it('counts the pyramid: every distinct suite once, PNG baselines, acceptance scenarios only', async () => {
      // Act
      await measure();

      // Assert
      expect(written().pyramid).toEqual({ unit: 12, visual: 1, acceptance: 2 });
    });

    describe('with a Playwright config that states its lanes', () => {
      const CONFIG = 'apps/e2e/playwright.config.ts';
      const counts = () => (fake as { featureCounts?: object }).featureCounts;
      const said = () => stderr.mock.calls.map(([line]) => String(line)).join('');
      const lane = (options: string) => {
        fake.git.listed['*playwright*.config.*'] = [CONFIG, 'apps/e2e/playwright.md'];
        fake.files.set(at(CONFIG), `export default defineBddConfig({ ${options} });`);
      };

      it('counts every feature a lane runs, whatever its folder', async () => {
        // Arrange
        lane("features: 'features/**/*.feature'");

        // Act
        await measure();

        // Assert
        expect(written().pyramid).toMatchObject({ acceptance: 7 });
        expect(counts()).toEqual({ census: 2, smoke: 5 });
      });

      it('leaves out a feature no lane compiles, without a word', async () => {
        // Arrange
        lane("features: 'features/acceptance/*.feature'");

        // Act
        await measure();

        // Assert
        expect(written().pyramid).toMatchObject({ acceptance: 2 });
        expect(counts()).toEqual({ census: 2, smoke: 0 });
        expect(said()).not.toContain('no lane runs');
      });

      it('leaves out the scenarios its tags do not keep, and says how many', async () => {
        // Arrange
        lane("features: 'features/acceptance/*.feature', tags: '@web'");

        // Act
        await measure();

        // Assert
        expect(written().pyramid).toMatchObject({ acceptance: 0 });
        expect((fake as { notRun?: object }).notRun).toEqual([
          {
            file: 'apps/e2e/features/acceptance/census.feature',
            scenarios: ['scenario 1', 'scenario 2'],
          },
        ]);
        expect(said()).toContain(
          'census: 2 scenario(s) written that no lane runs: not counted',
        );
        expect(said()).not.toContain('census: census:');
      });

      it('adds up two features of one name in two folders', async () => {
        // Arrange
        lane("features: 'features/**/*.feature'");
        const twin = 'apps/e2e/features/conformance/census.feature';
        fake.files.set(at(twin), '3');
        fake.git.listed['apps/e2e/features/**/*.feature']!.push(twin);

        // Act
        await measure();

        // Assert
        expect(counts()).toEqual({ census: 5, smoke: 5 });
        expect(written().pyramid).toMatchObject({ acceptance: 10 });
      });

      it('keeps a local feature out of the suite, though a lane runs it', async () => {
        // Arrange
        lane("features: 'features/**/*.feature'");
        const local = 'apps/e2e/features/local/smoke.feature';
        fake.files.set(at(local), '4');
        fake.git.listed['apps/e2e/features/**/*.feature']!.push(local);

        // Act
        await measure();

        // Assert
        expect(written().pyramid).toMatchObject({ acceptance: 7 });
        expect(counts()).toEqual({ census: 2, smoke: 9 });
      });

      it('counts as before, and says why, when a lane cannot be read', async () => {
        // Arrange
        lane('features: fromElsewhere()');

        // Act
        await measure();

        // Assert
        expect(written().pyramid).toMatchObject({ acceptance: 2 });
        expect(said()).toContain(
          `census: ${CONFIG}: its features cannot be read, so every scenario is counted, run or not`,
        );
        expect(said()).not.toContain('census: census:');
      });
    });

    it('splits the vitest cases by kind when every suite’s report lists its files', async () => {
      // Arrange
      fake.files.set(at('a.test.ts'), "import { add } from './add';");
      fake.files.set(
        at('b.test.tsx'),
        "import { render } from '@testing-library/react';",
      );
      suiteReport = {
        numTotalTests: 3,
        testResults: [
          { name: at('a.test.ts'), assertionResults: [{}, {}] },
          { name: at('b.test.tsx'), assertionResults: [{}] },
          { name: at('gone.test.ts'), assertionResults: [] },
        ],
      };

      // Act
      await measure();

      // Assert: four suites ran, each reporting two unit tests and one integration test.
      expect(written().pyramid).toEqual({
        unit: 12,
        visual: 1,
        acceptance: 2,
        vitest: { unit: 8, integration: 4 },
      });
    });

    it('states each workspace’s code dimension from what its suite left behind', async () => {
      // Act
      await measure();

      // Assert
      expect(dimension('code')).toEqual({
        'apps/census': {
          dimension: 'code',
          state: 'measured',
          opts: { facts: true, asProcess: ['as-process'] },
        },
        'apps/storybook': {
          dimension: 'code',
          state: 'unmeasured',
          reason: 'No vitest config',
        },
        'apps/e2e': {
          dimension: 'code',
          state: 'unmeasured',
          reason: 'No coverage block in apps/e2e/vitest.config.ts',
        },
        'apps/blank': { dimension: 'code', state: 'not-applicable', reason: 'No code' },
        'packages/ui': {
          dimension: 'code',
          state: 'unmeasured',
          reason: 'The coverage run wrote no summary',
        },
        scripts: {
          dimension: 'code',
          state: 'measured',
          opts: { floor: 70, facts: true, asProcess: ['as-process'] },
        },
      });
    });

    it('states each workspace’s visual dimension by what kind of workspace it is', async () => {
      // Act
      await measure();

      // Assert
      expect(dimension('visual')).toEqual({
        'apps/census': {
          dimension: 'visual',
          state: 'app',
          wsPath: 'apps/census',
          routes: { routes: 1 },
        },
        'apps/storybook': {
          dimension: 'visual',
          state: 'not-applicable',
          reason: 'Renders the stories; owns none',
        },
        'apps/e2e': {
          dimension: 'visual',
          state: 'app',
          wsPath: 'apps/e2e',
          routes: null,
        },
        'apps/blank': {
          dimension: 'visual',
          state: 'not-applicable',
          reason: 'No components',
        },
        'packages/ui': { dimension: 'visual', state: 'ui' },
        scripts: {
          dimension: 'visual',
          state: 'not-applicable',
          reason: 'No components',
        },
      });
    });

    it('gives the acceptance dimension only to a deployed app, naming why the others have none', async () => {
      // Act
      await measure();

      // Assert
      expect(dimension('acceptance')).toMatchObject({
        'apps/census': { state: 'measured' },
        'apps/e2e': { state: 'not-applicable', reason: 'The acceptance suite itself' },
        'apps/blank': { state: 'not-applicable', reason: 'Not a deployed app' },
      });
    });

    it('runs coverage only where the config measures it, the shared config from the root', async () => {
      // Act
      await measure();

      // Assert
      const runs = Object.fromEntries(
        vitestRuns().map(([, args, opts]) => [opts.cwd, args as string[]]),
      );
      expect(Object.keys(runs)).toEqual([
        at('apps/census'),
        at('apps/e2e'),
        at('packages/ui'),
        ROOT,
      ]);
      expect(runs[at('apps/e2e')]).toContain('--coverage.enabled=false');
      expect(runs[at('apps/census')]).toContain('--coverage.reporter=json-summary');
      expect(runs[ROOT]).toEqual(
        expect.arrayContaining(['--config', 'vitest.sandcastle.config.mts']),
      );
    });

    it('hands the lib only the V8 coverage files the suites’ child processes wrote', async () => {
      // Act
      await measure();

      // Assert
      expect(libs.testedAsProcess).toHaveBeenCalledWith(
        ['v8', 'v8', 'v8', 'v8'],
        ['apps/census/lib/a.ts'],
      );
    });

    it('merges every measured suite’s coverage map into the one file fallow reads', async () => {
      // Act
      await measure();

      // Assert
      expect(
        Object.keys(JSON.parse(fake.files.get(path.join(OUT, 'coverage-final.json'))!)),
      ).toEqual([
        path.join(OUT, 'apps_census_vitest.config.mts'),
        path.join(OUT, 'packages_ui_vitest.config.mts'),
        path.join(OUT, 'vitest.sandcastle.config.mts'),
      ]);
    });

    it('records the duplication and the functions over the cognitive ceiling in history', async () => {
      // Act
      await measure();

      // Assert
      expect(JSON.parse(fake.written.get(HISTORY)!)).toEqual({
        points: [{ point: { dupPct: 1.5, overCeiling: 1 } }],
      });
    });

    it('reports the gaps opened and closed against the committed measurement', async () => {
      // Act
      await measure();

      // Assert
      expect(logged()).toContain('1 gaps at abc1234');
      expect(logged()).toContain('+ opened-gap');
      expect(logged()).toContain('- closed-gap');
      expect(logged()).toContain('? waiting-gap: not confirmed');
      expect(logged()).toContain('? dropped-gap: no longer measured');
    });

    it('starts a history when none is committed', async () => {
      // Act
      await measure();

      // Assert
      expect(libs.withPoint).toHaveBeenCalledWith(undefined, expect.anything());
    });
  });

  describe('this repository’s suites', () => {
    it('run with no turbo prerequisite before them', async () => {
      // Act
      await measure();

      // Assert
      expect(turboRuns()).toEqual([]);
      expect(libs.testPrerequisites).not.toHaveBeenCalled();
    });
  });

  describe('this repository’s serve entries (serve.json)', () => {
    it('lays them over the default config, checked against the checkout', async () => {
      // Act
      await measure();

      // Assert
      const [value, checkout] = libs.readConfig.mock.calls[0]!;
      expect(value).toEqual({ ...HOME_CONFIG, serve: SERVE });
      expect(checkout.featureNames).toEqual(['census', 'smoke']);
      expect(checkout.tracks('apps/census')).toBe(true);
      expect(checkout.tracks('designs/nowhere')).toBe(false);
      expect(libs.validateMeasurement.mock.calls[0]![1]).toEqual({
        ...HOME_CONFIG,
        serve: SERVE,
      });
    });

    it('stops before any suite runs when an entry is wrong, naming it', async () => {
      // Arrange
      libs.readConfig.mockReturnValueOnce({
        problems: ['serve.apps/cencus: apps/cencus is not in apps'],
      });

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toContain(MEASUREMENT.replace('measurement.json', 'serve.json'));
      expect(logged()).toContain('serve.apps/cencus: apps/cencus is not in apps');
      expect(fake.spawn).not.toHaveBeenCalled();
    });

    it('stops when the file is not JSON', async () => {
      // Arrange
      fake.files.set(at('apps/census/serve.json'), '{ nope');

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toContain('serve.json cannot be read');
      expect(fake.spawn).not.toHaveBeenCalled();
    });

    it('are never read for another checkout', async () => {
      // Arrange
      fake.files.delete(at('apps/census/serve.json'));
      process.argv = [...process.argv, '--root', '/nowhere', '--out', '/out'];

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toContain('--root /nowhere does not exist');
      expect(logged()).not.toContain('serve.json');
    });
  });

  describe('the layout shift stage', () => {
    /** Each measurer call's own arguments, in order, and the Storybook build among them. */
    const steps = () =>
      fake.spawn.mock.calls.flatMap(([command, args]) => {
        const [, second, third] = args as string[];
        if (command === process.execPath) return [second!];
        return second === 'run' && third === 'build' ? ['storybook build'] : [];
      });
    /** The measurer finds every control page right and reads census as `side`. */
    const readsCensus = (side: object, control = { status: 0, stdout: '' }) =>
      fake.spawn.mockImplementation((command, args, opts) => {
        if (command !== process.execPath) return spawnTools(command, args, opts);
        if (args[1] === '--self-check') return { ...control, stderr: '' };
        if (args[1] === '--tags') return { status: 0, stdout: '{}', stderr: '' };
        fake.files.set(args[args.indexOf('--out') + 1], JSON.stringify(side));
        return { status: 0, stdout: '', stderr: '' };
      });

    it('puts what each side read in the app’s measured Visual', async () => {
      // Arrange
      fake.visualState = 'measured';
      const side = { state: 'measured', routes: [], unmatched: [] };
      readsCensus(side);

      // Act
      await measure();

      // Assert
      const visual = dimension('visual')['apps/census'] as { layoutShift?: unknown };
      expect(visual.layoutShift).toMatchObject({
        production: { url: 'https://census.example.com', result: side },
        local: side,
        unconfirmed: [],
      });
    });

    it('runs before Storybook is built, with no build of it on disk', async () => {
      // Arrange
      const build = at('apps/storybook/storybook-static/index.json');
      const onDisk: boolean[] = [];
      readsCensus({ state: 'measured', routes: [], unmatched: [] });
      const run = fake.spawn.getMockImplementation()!;
      fake.spawn.mockImplementation((command, args, opts) => {
        if (args[1] === '--app') onDisk.push(fake.files.has(build));
        return run(command, args, opts);
      });

      // Act
      await measure();

      // Assert
      expect(steps()).toEqual([
        '--tags',
        '--self-check',
        '--app',
        '--app',
        'storybook build',
      ]);
      expect(onDisk).toEqual([false, false]);
    });

    it('finishes without a browser, and says so on its last line', async () => {
      // Arrange
      const said = 'The control failed: no browser installed\n';
      readsCensus({}, { status: 1, stdout: said });

      // Act
      await measure();

      // Assert
      expect(fake.written.has(MEASUREMENT)).toBe(true);
      expect(String(stderr.mock.calls.at(-1)![0])).toContain(
        'no browser installed. Install it: pnpm',
      );
    });
  });

  describe('the routes the acceptance suite opens', () => {
    const VISITS = { task: 'e2e', results: 'test-results' };

    it('are asked of the deployed apps alone, and join their Acceptance', async () => {
      // Arrange
      const apps = { census: 'apps/census' };
      libs.readConfig.mockReturnValueOnce({
        config: { ...HOME_CONFIG, apps, visits: VISITS },
      });

      // Act
      await measure();

      // Assert
      expect(libs.routeVisitsStage).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ root: ROOT, routes: { 'apps/census': ['/'] } }),
      );
      expect(dimension('acceptance')).toMatchObject({
        'apps/census': { state: 'measured', routes: { visited: ['/'], unvisited: [] } },
      });
    });

    it('are not read where the config names no suite to run for them', async () => {
      // Act
      await measure();

      // Assert
      expect(libs.routeVisitsStage).not.toHaveBeenCalled();
      expect(dimension('acceptance')['apps/census']).not.toHaveProperty('routes');
    });
  });

  describe('the metadata of its pages', () => {
    const metadataOf = (path: string) =>
      (dimension('visual')[path] as { pageMetadata?: unknown }).pageMetadata;

    beforeEach(() => {
      fake.files.set(at('apps/census/app/page.tsx'), 'the page');
    });

    it('is read for an App Router app alone, from its own app directory', async () => {
      // Arrange
      fake.visualState = 'measured';

      // Act
      await measure();

      // Assert
      expect(metadataOf('apps/census')).toEqual({ at: 'app', source: 'the page' });
      expect(metadataOf('apps/e2e')).toBeUndefined();
    });

    it('is not drawn where Visual is not measured', async () => {
      // Act
      await measure();

      // Assert
      expect(metadataOf('apps/census')).toBeUndefined();
    });
  });

  describe('the files that may shift', () => {
    const rowsOf = (path: string) =>
      (dimension('visual')[path] as { mayShift?: unknown }).mayShift;
    const NOTICE = {
      file: 'app/page.tsx',
      line: 2,
      cause: 'suspense-without-fallback',
    };

    beforeEach(() => {
      fake.visualState = 'measured';
      fake.files.set(
        at('apps/census/app/page.tsx'),
        'export default () => (\n  <Suspense fallback={null}><Notice /></Suspense>\n);',
      );
    });

    it('are listed in a measured Visual, and an empty list says none was found', async () => {
      // Act
      await measure();

      // Assert
      expect(rowsOf('apps/census')).toEqual([NOTICE]);
      expect(rowsOf('apps/e2e')).toEqual([]);
    });

    it('are not looked for where Visual is not measured', async () => {
      // Act
      await measure();

      // Assert
      expect(dimension('visual')['apps/storybook']!.state).toBe('not-applicable');
      expect(rowsOf('apps/storybook')).toBeUndefined();
    });

    it('are listed for an app with no serve entry', async () => {
      // Arrange
      fake.files.set(at('apps/census/serve.json'), '{}');

      // Act
      await measure();

      // Assert
      expect(rowsOf('apps/census')).toEqual([NOTICE]);
      expect(dimension('visual')['apps/census']).not.toHaveProperty('layoutShift');
    });

    it.each([
      ['no browser is installed', 'The control failed: no browser installed\n'],
      ['a control page read wrong', 'The control failed: control.html read 0\n'],
    ])('are listed when %s', async (_, said) => {
      // Arrange
      fake.spawn.mockImplementation((command, args, opts) =>
        command === process.execPath && args[1] === '--self-check'
          ? { status: 1, stdout: said, stderr: '' }
          : spawnTools(command, args, opts),
      );

      // Act
      await measure();

      // Assert
      expect(rowsOf('apps/census')).toEqual([NOTICE]);
      expect(dimension('visual')['apps/census']).toMatchObject({
        layoutShift: { local: { state: 'unmeasured' } },
      });
    });
  });

  describe('on a dirty tree', () => {
    it('refuses before running anything', async () => {
      // Arrange
      fake.git.dirty = ' M apps/census/lib/a.ts';

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toContain('the tree is dirty');
      expect(fake.spawn).not.toHaveBeenCalled();
    });

    it('measures anyway with --allow-dirty', async () => {
      // Arrange
      fake.git.dirty = ' M apps/census/lib/a.ts';
      process.argv.push('--allow-dirty');

      // Act
      await measure();

      // Assert
      expect(fake.written.has(MEASUREMENT)).toBe(true);
    });
  });

  describe('when something fails', () => {
    it('writes nothing when a file fails validation, and names every failing path', async () => {
      // Arrange
      libs.validateMeasurement.mockReturnValueOnce(['workspaces[0].path: required']);
      libs.validateHistory.mockReturnValueOnce(['points: empty']);

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(fake.written.size).toBe(0);
      expect(logged()).toContain('nothing was written; 2 problem(s)');
      expect(logged()).toContain('measurement.json workspaces[0].path: required');
      expect(logged()).toContain('history.json points: empty');
    });

    it('exits with the tail of what a failing suite printed', async () => {
      // Arrange
      fake.spawn.mockImplementation((command: string, args: string[], opts) =>
        args[0] === 'exec'
          ? { status: 1, stdout: '', stderr: 'FAIL lib/a.test.ts' }
          : spawnTools(command, args, opts),
      );

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toMatch(/pnpm exec vitest run .* exited 1\nFAIL lib\/a\.test\.ts/);
      expect(fake.written.size).toBe(0);
    });

    it('exits when fallow reports an error instead of a report', async () => {
      // Arrange
      fake.spawn.mockImplementation((command: string, args: string[], opts) =>
        command === 'npx'
          ? { status: 2, stdout: JSON.stringify({ error: true, message: 'bad flag' }) }
          : spawnTools(command, args, opts),
      );

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toContain('fallow health --score');
      expect(logged()).toContain(': bad flag');
    });

    it('refuses a feature file the feature → app map does not know', async () => {
      // Arrange
      libs.unmappedFeatures.mockReturnValueOnce(['new-thing']);

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toContain(
        'features missing from apps/census/lib/features.ts: new-thing',
      );
      expect(exit).toHaveBeenCalledWith(1);
    });
  });

  describe('measuring another checkout (--root, --out)', () => {
    const OTHER = '/elsewhere/landing-lab';
    const DATA = '/data/landing-lab';
    const there = (p: string) => path.join(OTHER, p);
    const CHILD_CONFIG = {
      ...HOME_CONFIG,
      repo: 'climaa/landing-lab',
      apps: { web: 'apps/web' },
    };
    const elsewhere = (...extra: string[]) => {
      process.argv = [
        process.argv[0]!,
        'vitest',
        '--root',
        OTHER,
        '--out',
        DATA,
        ...extra,
      ];
    };
    const writtenThere = () =>
      JSON.parse(fake.files.get(path.join(DATA, 'measurement.json'))!) as Measurement & {
        repo: string;
      };

    beforeEach(() => {
      fake.files.clear();
      seedRepository(OTHER);
      fake.files.set(there('census.config.json'), JSON.stringify(CHILD_CONFIG));
      fake.files.set(
        there('node_modules/fallow/package.json'),
        JSON.stringify({ version: '3.30.0' }),
      );
      elsewhere();
    });

    it('writes both files and the checkout’s config under --out, and nothing inside the checkout', async () => {
      // Arrange
      const before = [...fake.files.keys()].filter((k) => k.startsWith(`${OTHER}/`));

      // Act
      await measure();

      // Assert
      expect(writtenThere().repo).toBe('climaa/landing-lab');
      expect(fake.files.has(path.join(DATA, 'history.json'))).toBe(true);
      expect(JSON.parse(fake.files.get(path.join(DATA, 'census.config.json'))!)).toEqual(
        CHILD_CONFIG,
      );
      expect([...fake.files.keys()].filter((k) => k.startsWith(`${OTHER}/`))).toEqual(
        before,
      );
      expect(fake.written.size).toBe(0);
    });

    describe('with a copy of a core package', () => {
      beforeEach(() => {
        fake.files.set(
          there('packages/logger/package.json'),
          JSON.stringify({ name: '@lab/logger' }),
        );
        fake.files.set(there('packages/logger/vitest.config.ts'), 'coverage');
        fake.git.listed['packages/*/package.json'] = [
          'packages/logger/package.json',
          'packages/ui/package.json',
        ];
      });

      it('leaves it to the parent: named, and neither run nor measured', async () => {
        // Act
        await measure();

        // Assert
        const { leftOut, workspaces } = writtenThere() as unknown as {
          leftOut: unknown;
          workspaces: { path: string }[];
        };
        expect(leftOut).toEqual([{ name: '@lab/logger', path: 'packages/logger' }]);
        expect(workspaces.map((ws) => ws.path)).not.toContain('packages/logger');
        expect(workspaces.map((ws) => ws.path)).toContain('packages/ui');
        const ran = vitestRuns().map(([, , opts]) => (opts as { cwd: string }).cwd);
        expect(ran).not.toContain(there('packages/logger'));
        expect(logged()).toContain('left to the parent to measure: packages/logger');
      });

      describe('and of the Storybook kit', () => {
        const leftToParent = () => libs.deriveGaps.mock.calls.at(-1)![4];

        beforeEach(() => {
          fake.files.set(
            there('packages/storybook-kit/package.json'),
            JSON.stringify({ name: '@lab/storybook-kit' }),
          );
          fake.git.listed['packages/*/package.json'] = [
            'packages/logger/package.json',
            'packages/storybook-kit/package.json',
            'packages/ui/package.json',
          ];
        });

        it('leaves the Storybook built on it to the parent’s scenario', async () => {
          // Arrange
          fake.files.set(
            there('apps/storybook/package.json'),
            JSON.stringify({
              name: '@lab/storybook',
              devDependencies: { '@lab/storybook-kit': 'workspace:*' },
            }),
          );

          // Act
          await measure();

          // Assert
          expect(leftToParent()).toEqual(['apps/storybook']);
        });

        it('asks the scenario of a Storybook not built on it', async () => {
          // Act
          await measure();

          // Assert
          expect(leftToParent()).toEqual([]);
        });
      });

      it('hands Health no row of it', async () => {
        // Arrange
        const kept = { path: 'apps/web/a.ts' };
        fake.spawn.mockImplementation((command: string, args: string[], opts: never) =>
          command === 'npx' || args[1] === 'fallow'
            ? {
                status: 1,
                stdout: JSON.stringify({
                  ...FALLOW_REPORT,
                  hotspots: [{ path: 'packages/logger/src/index.ts' }, kept],
                }),
                stderr: '',
              }
            : spawnTools(command, args, opts),
        );

        // Act
        await measure();

        // Assert
        expect(libs.repositoryHealth.mock.calls[0]![0].health).toMatchObject({
          hotspots: [kept],
        });
      });
    });

    it('counts no test of the scripts it leaves to the parent', async () => {
      // Arrange
      const pseudoWorkspaces = [
        { name: 'scripts/', path: 'scripts' },
        { name: 'tools/', path: 'tools' },
      ];
      fake.files.set(
        there('census.config.json'),
        JSON.stringify({ ...CHILD_CONFIG, pseudoWorkspaces }),
      );
      fake.git.listed.tools = ['tools/own.mjs'];
      suiteReport = {
        numTotalTests: 3,
        testResults: [
          { name: there('scripts/__tests__/gate.test.ts'), assertionResults: [{}, {}] },
          { name: there('tools/__tests__/own.test.ts'), assertionResults: [{}] },
        ],
      };

      // Act
      await measure();

      // Assert: four suites ran, each reporting the one test that is the child's own.
      expect(writtenThere().pyramid).toMatchObject({ unit: 4, vitest: { unit: 4 } });
    });

    it('copies the checkout’s tokens, faces and their woff2 under --out/look', async () => {
      // Arrange
      fake.files.set(there('packages/ui/src/tokens.css'), ':root { --x: 1; }');
      fake.files.set(there('packages/ui/src/fonts.css'), '@font-face {}');
      fake.files.set(there('packages/ui/src/fonts/manrope-400.woff2'), 'wOF2');
      fake.files.set(there('packages/ui/src/fonts/OFL-Manrope.txt'), 'licence');
      const before = [...fake.files.keys()].filter((k) => k.startsWith(`${OTHER}/`));

      // Act
      await measure();

      // Assert
      const look = (p: string) => fake.files.get(path.join(DATA, 'look', p));
      expect(look('tokens.css')).toBe(':root { --x: 1; }');
      expect(look('fonts.css')).toBe('@font-face {}');
      expect(look('fonts/manrope-400.woff2')).toBe('wOF2');
      expect(look('fonts/OFL-Manrope.txt')).toBeUndefined();
      expect([...fake.files.keys()].filter((k) => k.startsWith(`${OTHER}/`))).toEqual(
        before,
      );
    });

    it('derives a chart scale beside tokens that define none', async () => {
      // Arrange
      fake.files.set(
        there('packages/ui/src/tokens.css'),
        `:root { --color-bg: #fafaf9; --color-accent: #2148e6; }
[data-theme='dark'] { --color-bg: #0f1012; --color-accent: #8aa4ff; }`,
      );

      // Act
      await measure();

      // Assert
      const charts = fake.files.get(path.join(DATA, 'look', 'charts.css'));
      expect(charts).toContain('--color-chart-2: #af0065;');
      expect(charts).toContain('--color-chart-4-tint: #0a4f49;');
    });

    it('derives no chart scale for tokens that carry their own', async () => {
      // Arrange
      fake.files.set(
        there('packages/ui/src/tokens.css'),
        ':root { --color-bg: #fafaf9; --color-accent: #2148e6; --color-chart: #123456; }',
      );

      // Act
      await measure();

      // Assert
      expect(fake.files.has(path.join(DATA, 'look', 'charts.css'))).toBe(false);
    });

    it('takes the tokens from a packages/tokens workspace when packages/ui has none', async () => {
      // Arrange
      fake.files.set(there('packages/tokens/tokens.css'), ':root { --y: 2; }');
      fake.files.set(there('packages/ui/src/fonts.css'), '@font-face {}');

      // Act
      await measure();

      // Assert
      const look = (p: string) => fake.files.get(path.join(DATA, 'look', p));
      expect(look('tokens.css')).toBe(':root { --y: 2; }');
      expect(look('fonts.css')).toBe('@font-face {}');
    });

    it('takes the look from packages/ui-extend over what packages/ui still holds', async () => {
      // Arrange
      fake.files.set(there('packages/ui/src/tokens.css'), ':root { --x: 1; }');
      fake.files.set(there('packages/ui-extend/src/tokens.css'), ':root { --own: 1; }');
      fake.files.set(there('packages/ui-extend/src/fonts.css'), '@font-face {}');
      fake.files.set(there('packages/ui-extend/src/fonts/plex.woff2'), 'wOF2');

      // Act
      await measure();

      // Assert
      const look = (p: string) => fake.files.get(path.join(DATA, 'look', p));
      expect(look('tokens.css')).toBe(':root { --own: 1; }');
      expect(look('fonts.css')).toBe('@font-face {}');
      expect(look('fonts/plex.woff2')).toBe('wOF2');
    });

    it('leaves no look for a checkout with no design system', async () => {
      // Act
      await measure();

      // Assert
      const look = [...fake.files.keys()].filter((k) =>
        k.startsWith(path.join(DATA, 'look')),
      );
      expect(look).toEqual([]);
    });

    describe('with hidden couplings it accepts', () => {
      const PAIR = {
        paths: ['apps/web/a.ts', 'scripts/b.mjs'],
        reason: 'One release bumps both.',
      };
      const coupling = (partner: string) =>
        `Changes with ${partner} in 6 commits (60% coupling) without an import, make the dependency explicit or move the shared logic into one module`;

      beforeEach(() => {
        fake.files.set(
          there('census.config.json'),
          JSON.stringify({ ...CHILD_CONFIG, acceptedCouplings: [PAIR] }),
        );
      });

      it('hands Health no target an accepted pair explains', async () => {
        // Arrange
        const kept = { path: 'apps/web/a.ts', recommendation: coupling('c.ts') };
        fake.spawn.mockImplementation((command: string, args: string[], opts: never) =>
          command === 'npx' || args[1] === 'fallow'
            ? {
                status: 1,
                stdout: JSON.stringify({
                  ...FALLOW_REPORT,
                  targets: [
                    { path: 'apps/web/a.ts', recommendation: coupling('b.mjs') },
                    kept,
                  ],
                }),
                stderr: '',
              }
            : spawnTools(command, args, opts),
        );

        // Act
        await measure();

        // Assert
        expect(libs.repositoryHealth.mock.calls[0]![0].health.targets).toEqual([kept]);
        expect(logged()).not.toContain('stale');
        expect(writtenThere().health.acceptedCouplings).toEqual([PAIR]);
      });

      it('hands Health no component coupled with its own sheet', async () => {
        // Arrange
        fake.files.set(there('apps/web/Card.css'), '.card {}');
        const kept = { path: 'apps/web/Home.tsx', recommendation: coupling('Card.css') };
        fake.spawn.mockImplementation((command: string, args: string[], opts: never) =>
          command === 'npx' || args[1] === 'fallow'
            ? {
                status: 1,
                stdout: JSON.stringify({
                  ...FALLOW_REPORT,
                  targets: [
                    { path: 'apps/web/Card.tsx', recommendation: coupling('Card.css') },
                    kept,
                  ],
                }),
                stderr: '',
              }
            : spawnTools(command, args, opts),
        );

        // Act
        await measure();

        // Assert
        expect(libs.repositoryHealth.mock.calls[0]![0].health.targets).toEqual([kept]);
      });

      it('names a pair fallow does not report as stale, and still writes', async () => {
        // Act: the stand-in fallow reports no target at all.
        await measure();

        // Assert
        expect(logged()).toContain(
          'acceptedCouplings.0: fallow reports no hidden coupling between apps/web/a.ts and scripts/b.mjs',
        );
        expect(writtenThere().repo).toBe('climaa/landing-lab');
        expect(writtenThere().health).not.toHaveProperty('acceptedCouplings');
      });
    });

    it('runs every tool inside the checkout, its reports under --out', async () => {
      // Act
      await measure();

      // Assert
      for (const [, , opts] of fake.spawn.mock.calls)
        expect((opts as { cwd: string }).cwd.startsWith(OTHER)).toBe(true);
      for (const [, args, opts] of vitestRuns()) {
        expect(flag(args as string[], '--outputFile')).toContain(`${DATA}/.census/`);
        expect((opts as { env: Record<string, string> }).env.NODE_V8_COVERAGE).toBe(
          `${DATA}/.census/child-coverage`,
        );
      }
    });

    it('runs the fallow the checkout pins, and names its version', async () => {
      // Act
      await measure();

      // Assert
      const fallowRuns = fake.spawn.mock.calls.filter(([, args]) =>
        (args as string[]).includes('--format'),
      );
      expect(fallowRuns.length).toBeGreaterThan(0);
      for (const [command, args] of fallowRuns) {
        expect(command).toBe('pnpm');
        expect((args as string[]).slice(0, 2)).toEqual(['exec', 'fallow']);
      }
      expect(writtenThere().tools.fallow).toBe('3.30.0');
    });

    it('asks fallow for no snapshot: it refuses a path outside the checkout it analyses', async () => {
      // Act
      await measure();

      // Assert
      for (const [, args] of fake.spawn.mock.calls)
        expect(args).not.toContain('--save-snapshot');
    });

    it('reads vitest’s version from the first workspace that has it', async () => {
      // Arrange
      fake.files.delete(there('apps/census/node_modules/vitest/package.json'));
      fake.files.set(
        there('packages/ui/node_modules/vitest/package.json'),
        JSON.stringify({ version: '5.9.9' }),
      );

      // Act
      await measure();

      // Assert
      expect(writtenThere().tools.vitest).toBe('5.9.9');
    });

    it('exits when a tool is installed nowhere it looked', async () => {
      // Arrange
      fake.files.delete(there('node_modules/fallow/package.json'));

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toContain('fallow is installed in none of: .');
    });

    it('hands the checkout’s config to every rule that reads the feature map', async () => {
      // Act
      await measure();

      // Assert
      expect(libs.unmappedFeatures.mock.calls[0]![1]).toEqual(CHILD_CONFIG);
      expect(libs.validateMeasurement.mock.calls[0]![1]).toEqual(CHILD_CONFIG);
      expect(libs.historyPoint.mock.calls[0]![2]).toEqual(CHILD_CONFIG);
    });

    it('leaves Visual unmeasured in a checkout with no Storybook, and still finishes', async () => {
      // Arrange: an app whose components a Storybook build would have measured.
      fake.files.set(
        there('census.config.json'),
        JSON.stringify({ ...CHILD_CONFIG, storybook: null }),
      );
      fake.visualState = 'measured';

      // Act
      await measure();

      // Assert
      const census = writtenThere().workspaces.find((ws) => ws.path === 'apps/census')!;
      expect(census.dimensions.visual).toEqual({
        dimension: 'visual',
        state: 'unmeasured',
        reason: 'The repository has no Storybook',
      });
      expect(turboRuns().join('\n')).not.toContain('storybook');
      expect(logged()).toContain('layout shift: skipped');
    });

    it('tells the validator what the checkout holds', async () => {
      // Act
      await measure();

      // Assert
      const [value, checkout] = libs.readConfig.mock.calls[0]!;
      expect(value).toEqual(CHILD_CONFIG);
      expect(checkout.featureNames).toEqual(['census', 'smoke']);
      expect(checkout.has('apps/census')).toBe(true);
      expect(checkout.has('apps/nowhere')).toBe(false);
    });

    it("tells the validator an app's routes, read from its app/ files", async () => {
      // Act
      fake.git.listed['apps/census/app'] = ['apps/census/app/page.tsx'];
      await measure();

      // Assert
      const [, checkout] = libs.readConfig.mock.calls[0]!;
      expect(checkout.routes('apps/census')).toEqual(['/']);
      expect(checkout.routes('apps/nowhere')).toEqual([]);
    });

    it('compares against the measurement already under --out, and extends its history', async () => {
      // Arrange
      fake.files.set(path.join(DATA, 'measurement.json'), JSON.stringify({ gaps: [] }));
      fake.files.set(
        path.join(DATA, 'history.json'),
        JSON.stringify({ points: ['earlier'] }),
      );

      // Act
      await measure();

      // Assert
      const history = JSON.parse(fake.files.get(path.join(DATA, 'history.json'))!) as {
        points: unknown[];
      };
      expect(history.points).toHaveLength(2);
      expect(history.points[0]).toBe('earlier');
    });

    it('names census.config.json when a feature is not mapped', async () => {
      // Arrange
      libs.unmappedFeatures.mockReturnValueOnce(['new-thing']);

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toContain('features missing from census.config.json: new-thing');
    });

    describe('with no census.config.json, or one that leaves fields out', () => {
      /** The seeded checkout as discovery reads it: a pnpm monorepo whose one app is Next. */
      const discoverable = () => {
        fake.files.delete(there('census.config.json'));
        fake.files.set(there('package.json'), JSON.stringify({ name: 'landing-lab' }));
        fake.files.set(
          there('pnpm-workspace.yaml'),
          "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
        );
        fake.git.listed['*.feature'] = [
          'apps/e2e/features/acceptance/census.feature',
          'apps/e2e/features/smoke.feature',
        ];
        fake.git.listed['.'] = [
          ...fake.git.listed['.']!,
          'package.json',
          'pnpm-workspace.yaml',
          ...fake.git.listed['apps/*/package.json']!,
          ...fake.git.listed['packages/*/package.json']!,
        ];
      };
      const writtenConfig = () =>
        JSON.parse(fake.files.get(path.join(DATA, 'census.config.json'))!) as Record<
          string,
          unknown
        >;

      beforeEach(() => {
        discoverable();
        libs.statesEveryField.mockReturnValue(false);
      });
      afterEach(() => {
        libs.statesEveryField.mockReturnValue(true);
        fake.git.origin = 'git@github.com:climaa/landing-lab.git';
      });

      it('measures it from its discovered config, and writes that config under --out', async () => {
        // Act
        await measure();

        // Assert
        expect(writtenThere().repo).toBe('climaa/landing-lab');
        expect(writtenConfig()).toEqual({
          repo: 'climaa/landing-lab',
          storybook: null,
          sharedVitestConfig: null,
          pseudoWorkspaces: [],
          apps: { census: 'apps/census' },
          features: { census: 'census', smoke: 'census' },
          localFeatures: [],
        });
        expect(logged()).toContain(
          'no census.config.json: the config is discovered: census (apps/census)',
        );
      });

      it('checks the discovered config against the checkout, tolerating a feature no rule attributes', async () => {
        // Act
        await measure();

        // Assert
        const [, checkout, opts] = libs.configProblems.mock.calls[0]! as [
          unknown,
          { featureNames: string[] },
          unknown,
        ];
        expect(checkout.featureNames).toEqual(['census', 'smoke']);
        expect(opts).toEqual({ everyFeature: false });
      });

      it('lays the fields the file states over the discovered ones', async () => {
        // Arrange
        fake.files.set(
          there('census.config.json'),
          JSON.stringify({ repo: 'climaa/renamed', localFeatures: ['smoke'] }),
        );

        // Act
        await measure();

        // Assert
        expect(writtenConfig()).toMatchObject({
          repo: 'climaa/renamed',
          apps: { census: 'apps/census' },
          localFeatures: ['smoke'],
        });
        expect(logged()).toContain(
          'census.config.json states repo, localFeatures; the rest is discovered',
        );
      });

      it('holds every mapped feature to the file when it states features', async () => {
        // Arrange
        fake.files.set(
          there('census.config.json'),
          JSON.stringify({ features: { census: 'census', smoke: 'census' } }),
        );

        // Act
        await measure();

        // Assert
        expect(libs.configProblems.mock.calls[0]![2]).toEqual({ everyFeature: true });
      });

      it('names a feature no rule attributes, and measures the rest', async () => {
        // Arrange: a second app, so a feature named after neither has no app.
        fake.files.set(
          there('apps/blank/package.json'),
          JSON.stringify({ name: '@gate/blank', dependencies: { next: '16' } }),
        );

        // Act
        await measure();

        // Assert
        expect(writtenConfig()).toMatchObject({
          apps: { blank: 'apps/blank', census: 'apps/census' },
          features: { census: 'census' },
        });
        expect(logged()).toContain(
          'feature(s) no rule attributes to an app, counted in the suite and credited to none: smoke',
        );
      });

      it('stops before any suite runs when the discovered config disagrees with the checkout', async () => {
        // Arrange
        libs.configProblems.mockReturnValueOnce([
          'apps.web: apps/web is not a workspace',
        ]);

        // Act & Assert
        await expect(measure()).rejects.toThrow('exit 1');

        // Assert
        expect(logged()).toContain('apps.web: apps/web is not a workspace');
        expect(fake.spawn).not.toHaveBeenCalled();
      });

      it('asks for a repo when origin is not on GitHub and the file names none', async () => {
        // Arrange
        fake.git.origin = null;

        // Act & Assert
        await expect(measure()).rejects.toThrow('exit 1');

        // Assert
        expect(logged()).toContain('state "repo": "owner/name" in census.config.json');
        expect(fake.spawn).not.toHaveBeenCalled();
      });
    });

    it('refuses a config that is not JSON', async () => {
      // Arrange
      fake.files.set(there('census.config.json'), '{ nope');

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toContain('is not JSON');
      expect(fake.spawn).not.toHaveBeenCalled();
    });

    it('lists every problem the validator finds, before any suite runs', async () => {
      // Arrange
      libs.readConfig.mockReturnValueOnce({
        problems: [
          'apps.web: apps/web is not a workspace',
          'features: x.feature is not mapped to an app',
        ],
      });

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toContain('has 2 problem(s)');
      expect(logged()).toContain('apps.web: apps/web is not a workspace');
      expect(logged()).toContain('features: x.feature is not mapped to an app');
      expect(fake.spawn).not.toHaveBeenCalled();
    });

    it('refuses --root without --out, and --out without --root', async () => {
      // Act & Assert
      process.argv = [process.argv[0]!, 'vitest', '--root', OTHER];
      await expect(measure()).rejects.toThrow('exit 1');
      process.argv = [process.argv[0]!, 'vitest', '--out', DATA];
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged().match(/go together/g)).toHaveLength(2);
      expect(fake.spawn).not.toHaveBeenCalled();
    });

    it('refuses a flag with no directory after it', async () => {
      // Arrange
      process.argv = [process.argv[0]!, 'vitest', '--root', '--out', DATA];

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toContain('--root needs a directory');
    });

    it('refuses a --root that does not exist', async () => {
      // Arrange
      process.argv = [process.argv[0]!, 'vitest', '--root', '/nowhere', '--out', DATA];

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      // Assert
      expect(logged()).toContain('--root /nowhere does not exist');
    });

    describe('a workspace’s turbo test prerequisites', () => {
      const answer = (byName: Record<string, string[]>) =>
        libs.testPrerequisites.mockImplementation(
          (_dry: unknown, name: string) => byName[name] ?? [],
        );
      const failing = (task: string) =>
        fake.spawn.mockImplementation(
          (
            command: string,
            args: string[],
            opts: { cwd: string; env: Record<string, string> },
          ) =>
            args[1] === 'turbo' && args[3] === task
              ? { status: 1, stdout: '', stderr: '.next is missing' }
              : spawnTools(command, args, opts),
        );

      it('are read from one dry run of the checkout’s test task', async () => {
        // Act
        await measure();

        // Assert
        expect(turboRuns()).toEqual(['exec turbo run test --dry=json']);
        expect(libs.testPrerequisites.mock.calls[0]![0]).toEqual({
          tasks: ['the-dry-run'],
        });
        expect(libs.testPrerequisites.mock.calls.map(([, name]) => name)).toEqual([
          '@gate/census',
          '@gate/e2e',
          '@gate/ui',
          'scripts/',
        ]);
      });

      it('run through turbo in the checkout, before any suite', async () => {
        // Arrange
        answer({ '@gate/census': ['@gate/census#build', '@gate/census#build:postgres'] });

        // Act
        await measure();

        // Assert
        expect(turboRuns().slice(1)).toEqual([
          'exec turbo run @gate/census#build --output-logs=errors-only',
          'exec turbo run @gate/census#build:postgres --output-logs=errors-only',
        ]);
        const order = fake.spawn.mock.calls.map(([, args]) => (args as string[])[1]);
        expect(order.lastIndexOf('turbo')).toBeLessThan(order.indexOf('vitest'));
        for (const [, args, opts] of fake.spawn.mock.calls.filter(
          ([, args]) => (args as string[])[1] === 'turbo',
        )) {
          expect((opts as { cwd: string }).cwd).toBe(OTHER);
          expect(args).not.toContain('--dry');
        }
      });

      it('run once when two workspaces share one', async () => {
        // Arrange
        answer({ '@gate/census': ['@gate/ui#build'], '@gate/e2e': ['@gate/ui#build'] });

        // Act
        await measure();

        // Assert
        expect(turboRuns().slice(1)).toEqual([
          'exec turbo run @gate/ui#build --output-logs=errors-only',
        ]);
      });

      it('leave a workspace unmeasured, naming the one that failed, and measure the rest', async () => {
        // Arrange
        answer({ '@gate/census': ['@gate/census#build', '@gate/census#build:postgres'] });
        failing('@gate/census#build');

        // Act
        await measure();

        // Assert
        expect(
          writtenThere().workspaces.find((ws) => ws.path === 'apps/census')!.dimensions
            .code,
        ).toEqual({
          dimension: 'code',
          state: 'unmeasured',
          reason: 'Its test prerequisite @gate/census#build failed',
        });
        expect(turboRuns()).not.toContain(
          'exec turbo run @gate/census#build:postgres --output-logs=errors-only',
        );
        const suites = vitestRuns().map(([, , opts]) => (opts as { cwd: string }).cwd);
        expect(suites).not.toContain(there('apps/census'));
        expect(suites).toContain(there('packages/ui'));
        expect(logged()).toContain(
          'apps/census is unmeasured: its test prerequisite @gate/census#build failed',
        );
        expect(logged()).toContain('@gate/census#build exited 1\n.next is missing');
        expect(exit).not.toHaveBeenCalled();
      });

      it('leave every workspace that shares a failed one unmeasured, running it once', async () => {
        // Arrange
        answer({ '@gate/census': ['@gate/ui#build'], '@gate/e2e': ['@gate/ui#build'] });
        failing('@gate/ui#build');

        // Act
        await measure();

        // Assert
        const code = Object.fromEntries(
          writtenThere().workspaces.map((ws) => [ws.path, ws.dimensions.code]),
        );
        expect(code['apps/census']!.state).toBe('unmeasured');
        expect(code['apps/e2e']!.state).toBe('unmeasured');
        expect(turboRuns().filter((r) => r.includes('@gate/ui#build'))).toHaveLength(1);
      });

      it('stop the run when turbo cannot plan the checkout’s test task', async () => {
        // Arrange
        fake.spawn.mockImplementation(
          (
            command: string,
            args: string[],
            opts: { cwd: string; env: Record<string, string> },
          ) =>
            args.includes('--dry=json')
              ? { status: 1, stdout: '', stderr: 'Could not find task `test`' }
              : spawnTools(command, args, opts),
        );

        // Act & Assert
        await expect(measure()).rejects.toThrow('exit 1');

        // Assert
        expect(logged()).toContain('Could not find task `test`');
        expect(vitestRuns()).toEqual([]);
      });
    });

    it('records the components its config leaves without a story, each with why', async () => {
      // Arrange
      fake.files.set(
        there('census.config.json'),
        JSON.stringify({
          ...CHILD_CONFIG,
          noStory: { 'apps/census': { Card: 'Moved.' } },
        }),
      );

      // Act
      await measure();

      // Assert
      const app = writtenThere().workspaces.find((ws) => ws.path === 'apps/census')!;
      expect(app.dimensions.visual).toMatchObject({
        noStory: [{ component: 'Card', reason: 'Moved.' }],
      });
    });

    it('measures a checkout with no shared vitest config: its pseudo-workspaces run no suite', async () => {
      // Arrange
      fake.files.set(
        there('census.config.json'),
        JSON.stringify({ ...CHILD_CONFIG, sharedVitestConfig: null }),
      );

      // Act
      await measure();

      // Assert
      const scripts = writtenThere().workspaces.find((ws) => ws.path === 'scripts')!;
      expect(scripts.dimensions.code).toEqual({
        dimension: 'code',
        state: 'unmeasured',
        reason: 'No vitest config',
      });
      for (const [, args] of vitestRuns()) expect(args).not.toContain('--config');
    });
  });
});
