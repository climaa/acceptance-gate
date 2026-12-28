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

import type { Measurement } from '@/lib/measurement.ts';

/**
 * `pnpm census:measure --root --out --config <discovery.json> --level <n>`: audit
 * mode, measuring a repository this one does not own from what census:discover
 * said about it. Level 1 runs nothing of it, so the wiring to prove is what it
 * spawns (git and the pinned tools, fallow and for Python radon, complexipy and
 * vulture, nothing else), what it writes (nothing under --root) and what it
 * refuses before anything runs.
 *
 * The disk and the spawned tools are in memory, as in measure.test.ts; the
 * `lib/` rules are the real ones, so the measurement written is the one the
 * validator judges. Only the Health collector is a stand-in: its input is
 * fallow's JSON, which one canned report cannot shape for every call.
 */
const { fake } = vi.hoisted(() => ({
  fake: {
    /** Absolute path → contents. A directory exists when some file sits under it. */
    files: new Map<string, string>(),
    listed: {} as Record<string, string[]>,
    /** Every git invocation, as its arguments. */
    git: [] as string[][],
    spawn: vi.fn(),
  },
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
    rmSync: (p: string) => under(p).forEach((k) => fake.files.delete(k)),
    mkdirSync: () => undefined,
    writeFileSync: (p: string, text: string) => fake.files.set(p, text),
  };
});

vi.mock('node:child_process', () => ({
  execFileSync: (command: string, args: string[]) => {
    if (command !== 'git') throw new Error(`execFileSync ${command}`);
    fake.git.push(args);
    if (args[0] === 'rev-parse') return `${COMMIT}\n`;
    if (args[0] === 'status') return '';
    const asked = args.slice(args.indexOf('--') + 1);
    return asked.flatMap((p) => fake.listed[p] ?? []).join('\n');
  },
  spawnSync: (...call: unknown[]) => fake.spawn(...call),
}));

vi.mock('../lib/collect/health.ts', () => ({
  fileFacts: () => ({ scores: new Map(), untested: new Set() }),
  repositoryHealth: () => HEALTH,
  workspaceHealth: () => ({
    dimension: 'health',
    state: 'not-applicable',
    reason: 'No source file for fallow to score',
  }),
}));

const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const ROOT = '/elsewhere/landing';
const DATA = '/data/landing';
const CONFIG = path.join(DATA, 'discovery.json');
const SCRIPT = '../scripts/measure.mjs';
const there = (p: string) => path.join(ROOT, p);

/** A valid repository-wide Health block, as the stand-in collector returns it. */
const HEALTH = {
  score: 74.2,
  grade: 'C',
  penalties: [],
  dead: { files: 3, exports: 9, types: 2, unlistedDeps: 1, cycles: 0 },
  duplication: { semanticPct: 3.1, mildPct: 7.4, lines: 412, groups: 11 },
  hotspots: [],
  refactorTargets: [],
  profiles: { unitSize: [64.2, 21.3, 10.1, 4.4], interfacing: [77.5, 15.8, 5.2, 1.5] },
  crapOver30: 4,
  crapSource: 'estimated',
};

/**
 * What `fallow … --format json` prints: one report shape answers every call, so
 * it carries what the complexity, dead-code and dupes reports each say.
 */
const FALLOW_REPORT = {
  groups: [{ key: 'landing', health_score: { score: 74.2, grade: 'C', penalties: {} } }],
  findings: [
    { path: 'lib/a.ts', name: 'render', line: 3, cognitive: 25 },
    { path: 'lib/a.ts', name: 'small', line: 40, cognitive: 5 },
  ],
  unused_files: [{ path: 'lib/old.ts' }],
  unused_exports: [],
  unused_types: [],
  unlisted_dependencies: [],
  unused_dependencies: [{ package_name: 'lodash', path: 'package.json' }],
  unused_dev_dependencies: [],
  unused_optional_dependencies: [],
  circular_dependencies: [{ files: ['lib/b.ts', 'lib/a.ts'] }],
  clone_groups: [
    {
      line_count: 12,
      instances: [
        { file: 'lib/b.ts', start_line: 8 },
        { file: 'lib/a.ts', start_line: 30 },
      ],
    },
  ],
  vital_signs: { duplication_pct: 3.1 },
};

/** census:discover's answer for a Next App Router app at the root, with Playwright specs. */
const DISCOVERY = {
  schema: 1,
  repo: 'someone/landing',
  commit: COMMIT,
  languages: ['ts'],
  language: 'ts',
  node: null,
  packageManager: { name: 'npm', from: 'lockfile' },
  monorepo: { tool: 'none', workspaces: 'none' },
  workspaces: [
    {
      name: 'landing',
      path: '.',
      language: 'ts',
      category: 'apps',
      framework: 'next',
      router: 'app',
    },
  ],
  tests: [
    { workspace: '.', runner: 'vitest', config: 'vitest.config.ts', coverage: true },
  ],
  storybook: null,
  acceptance: { kind: 'playwright', specs: 3, paths: ['e2e'] },
  scaffolding: [],
  missing: [{ field: 'node', why: 'No .nvmrc, .node-version or engines.node' }],
};

/**
 * The checkout: `/` has an error and a not-found state but no loading one, and
 * `/about` has its own loading state and inherits the rest. A vitest config and
 * a Storybook-shaped tree sit there too, which level 1 must never run.
 */
function seedCheckout(discovery: unknown = DISCOVERY) {
  const tracked = [
    'package.json',
    'vitest.config.ts',
    'app/page.tsx',
    'app/error.tsx',
    'app/not-found.tsx',
    'app/about/page.tsx',
    'app/about/loading.tsx',
    'lib/a.ts',
    'e2e/home.spec.ts',
  ];
  for (const file of tracked) fake.files.set(there(file), '');
  fake.files.set(there('package.json'), JSON.stringify({ name: 'landing' }));
  fake.files.set(CONFIG, JSON.stringify(discovery));
  fake.listed = {
    '.': tracked,
    app: tracked.filter((f) => f.startsWith('app/')),
    'src/app': [],
  };
}

function spawnTools(command: string) {
  if (command === 'npx')
    return { status: 1, stdout: JSON.stringify(FALLOW_REPORT), stderr: '' };
  throw new Error(`${command} is not something level 1 runs`);
}

const audit = (...flags: string[]) => {
  process.argv = [process.argv[0]!, 'vitest', '--root', ROOT, '--out', DATA, ...flags];
};

async function measure(): Promise<void> {
  const { main } = (await import(SCRIPT)) as { main: () => void };
  main();
}

const written = () =>
  JSON.parse(fake.files.get(path.join(DATA, 'measurement.json'))!) as Measurement;
const underRoot = () => [...fake.files.keys()].filter((k) => k.startsWith(`${ROOT}/`));
/** The phase a `docker run` names (`--name census-audit-…-<phase>`); `undefined` for another call. */
const phaseName = (args: string[]) =>
  args[0] === 'run' ? args[args.indexOf('--name') + 1]!.split('-').at(-1) : undefined;

describe('census:measure in audit mode', () => {
  const argv = process.argv;
  let stderr: MockInstance<typeof process.stderr.write>;
  const logged = () => stderr.mock.calls.map(([line]) => String(line)).join('');

  beforeEach(() => {
    vi.resetModules();
    fake.files.clear();
    fake.git.length = 0;
    fake.spawn.mockReset().mockImplementation(spawnTools);
    seedCheckout();
    audit('--config', CONFIG, '--level', '1', '--allow-dirty');
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
  });

  describe('at level 1', () => {
    it('spawns only the pinned fallow through npx, without coverage, and otherwise only git', async () => {
      // Act
      await measure();

      const commands = fake.spawn.mock.calls.map(([command, args]) => [
        command,
        ...(args as string[]).slice(0, 2),
      ]);

      // Assert
      expect(new Set(commands.map((c) => c.join(' ')))).toEqual(
        new Set(['npx -y fallow@3.36.0']),
      );
      for (const [, args] of fake.spawn.mock.calls) {
        expect(args).not.toContain('--coverage');
        expect(args).not.toContain('--save-snapshot');
      }
      expect(new Set(fake.git.map((args) => args[0]))).toEqual(
        new Set(['ls-files', 'rev-parse']),
      );
    });

    it('writes nothing under --root', async () => {
      // Arrange
      const before = underRoot().map((k) => [k, fake.files.get(k)]);

      // Act
      await measure();

      // Assert
      expect(underRoot().map((k) => [k, fake.files.get(k)])).toEqual(before);
    });

    it('writes a measurement the validator accepts, with the discovery beside it, not a census.config.json', async () => {
      // Arrange
      const { validateMeasurement } = await import('@/lib/validate.ts');

      // Act
      await measure();

      // Assert
      expect(validateMeasurement(written())).toEqual([]);
      expect(JSON.parse(fake.files.get(CONFIG)!)).toEqual(DISCOVERY);
      expect(fake.files.has(path.join(DATA, 'census.config.json'))).toBe(false);
      expect(fake.files.has(path.join(DATA, 'history.json'))).toBe(true);
    });

    it('names its level, the discovery’s repo, commit and missing fields, fallow and node only, and an acceptance-only pyramid', async () => {
      // Act
      await measure();

      // Assert
      expect(written()).toMatchObject({
        repo: 'someone/landing',
        commit: COMMIT,
        level: 1,
        audit: { repo: 'someone/landing', commit: COMMIT, missing: DISCOVERY.missing },
        tools: { fallow: '3.36.0', node: process.versions.node },
        pyramid: { unit: 0, visual: 0, acceptance: 3 },
      });
      expect(Object.keys(written().tools)).toEqual(['fallow', 'node']);
    });

    it('sets a generated file aside from the gaps, and records how much it set aside', async () => {
      // Arrange: lib/a.ts is the one fallow names over the ceiling and in the clone.
      fake.files.set(there('lib/a.ts'), '// @generated by a tool\nexport {};\n');

      // Act
      await measure();

      // Assert
      expect(written().audit?.generated).toEqual({ files: 1, lines: 2 });
      expect(written().gaps.map((gap) => gap.kind)).not.toContain('over-ceiling');
      expect(written().gaps.map((gap) => gap.kind)).not.toContain('duplicate-block');
    });

    it('leaves Code and Visual unmeasured, naming the level, and Acceptance with the spec files counted for the repository', async () => {
      // Act
      await measure();

      // Assert
      expect(written().workspaces).toEqual([
        {
          name: 'landing',
          path: '.',
          category: 'apps',
          dimensions: {
            code: {
              dimension: 'code',
              state: 'unmeasured',
              reason: 'Level 1 runs no tests',
            },
            visual: {
              dimension: 'visual',
              state: 'unmeasured',
              reason: 'Level 1 builds no Storybook',
            },
            acceptance: {
              dimension: 'acceptance',
              state: 'unmeasured',
              reason:
                '3 Playwright spec files, counted for the repository: level 1 counts files, not scenarios, and ties none to one app',
            },
            health: expect.objectContaining({ dimension: 'health' }),
          },
        },
      ]);
    });

    it('still files what a route lacks, read from the app’s files', async () => {
      // Act
      await measure();

      // Assert
      expect(
        written()
          .gaps.filter((gap) => gap.dimension !== 'health')
          .map((gap) => gap.id),
      ).toEqual([
        'unmeasured-workspace:.',
        'route-state-missing:.:/:loading',
        'metadata-missing:.:/',
        'metadata-missing:.:/about',
        'metadata-base-missing:.',
      ]);
    });

    it('files what fallow found as Health gaps, one per finding, by kind', async () => {
      // Act
      await measure();

      // Assert
      expect(
        written()
          .gaps.filter((gap) => gap.dimension === 'health')
          .map((gap) => gap.id),
      ).toEqual([
        'over-ceiling:.:lib/a.ts:render',
        'dead-file:.:lib/old.ts',
        'unused-dependency:.:package.json:lodash',
        'duplicate-block:.:lib/a.ts:30',
        'cycle:.:lib/a.ts>lib/b.ts',
      ]);
    });

    it('prints how many gaps of each kind it filed', async () => {
      // Act
      await measure();

      // Assert
      expect(logged()).toMatch(/over-ceiling +1\n/);
      expect(logged()).toMatch(/cycle +1\n/);
      expect(logged()).toMatch(/acceptance-missing +0\n/);
    });

    it('records Code and Visual as null in the history, never 0', async () => {
      // Act
      await measure();

      const history = JSON.parse(fake.files.get(path.join(DATA, 'history.json'))!) as {
        points: { dimensions: Record<string, number | null> }[];
      };

      // Assert
      expect(history.points.at(-1)!.dimensions).toMatchObject({
        code: null,
        visual: null,
      });
    });

    it('counts a Gherkin suite’s scenarios from its .feature text', async () => {
      // Arrange
      seedCheckout({
        ...DISCOVERY,
        acceptance: { kind: 'gherkin', specs: 1, paths: ['features'] },
      });
      fake.files.set(
        there('features/home.feature'),
        'Feature: Home\n  Scenario: one\n    Given a\n  Scenario: two\n    Given b\n',
      );
      fake.listed['*.feature'] = ['features/home.feature'];

      // Act
      await measure();

      // Assert
      expect(written().pyramid.acceptance).toBe(2);
    });

    it('leaves the app’s Acceptance unmeasured when the repository has no suite', async () => {
      // Arrange
      seedCheckout({ ...DISCOVERY, acceptance: { kind: 'none', specs: 0, paths: [] } });

      // Act
      await measure();

      // Assert
      expect(written().workspaces[0]!.dimensions.acceptance).toEqual({
        dimension: 'acceptance',
        state: 'unmeasured',
        reason: 'No acceptance suite',
      });
    });

    it('files the app as having no acceptance suite when the repository has none', async () => {
      // Arrange
      seedCheckout({ ...DISCOVERY, acceptance: { kind: 'none', specs: 0, paths: [] } });

      // Act
      await measure();

      // Assert
      expect(written().gaps.filter((gap) => gap.dimension === 'acceptance')).toEqual([
        {
          id: 'acceptance-missing:.',
          dimension: 'acceptance',
          workspace: 'landing',
          kind: 'acceptance-missing',
          subject: '.',
          title: 'landing: no acceptance suite',
        },
      ]);
    });
  });

  /**
   * Level 2 asked for on the host: the run spawns `docker` and nothing else of
   * its own, so nothing of the audited repository runs here.
   */
  describe('at level 2, on the host', () => {
    /** Each docker call, with the phase a `run` names, so the order reads. */
    const dockerCalls = () =>
      (fake.spawn.mock.calls as [string, string[]][]).map(([command, args]) => {
        expect(command).toBe('docker');
        if (args[0] !== 'run') return args.slice(0, 2).join(' ');
        const name = args[args.indexOf('--name') + 1]!;
        return `run ${name.slice(name.lastIndexOf('-') + 1)}`;
      });
    const phaseArgs = (phase: string) =>
      (fake.spawn.mock.calls as [string, string[]][]).find(
        ([, args]) =>
          args[0] === 'run' && args[args.indexOf('--name') + 1]!.endsWith(`-${phase}`),
      )?.[1];

    /** Docker as it answers on a machine with it; `answer` overrides one phase's status. */
    const docker =
      (answer: (args: string[]) => object | undefined = () => undefined) =>
      (command: string, args: string[]) => {
        if (command !== 'docker')
          throw new Error(`${command} runs on the host at level 2`);
        return answer(args) ?? { status: 0, stdout: '', stderr: '' };
      };

    beforeEach(() => {
      fake.spawn.mockImplementation(docker());
      audit('--config', CONFIG, '--level', '2', '--allow-dirty');
    });

    it('builds the image, then prepares, installs through the proxy, measures, and cleans up, spawning docker alone', async () => {
      // Act
      await measure();

      // Assert
      expect(dockerCalls()).toEqual([
        'version --format',
        'image inspect',
        'build --file',
        'run prepare',
        'network create',
        'run proxy',
        'network connect',
        'run install',
        'run measure',
        'rm --force',
        'network rm',
        'volume rm',
      ]);
      expect(fake.git).toEqual([]);
    });

    it('hands the container the checkout read-only, and writes nothing under --root nor any measurement itself', async () => {
      // Arrange
      const before = underRoot().map((k) => [k, fake.files.get(k)]);

      // Act
      await measure();

      // Assert
      expect(phaseArgs('prepare')).toContain(
        `type=bind,source=${ROOT},target=/audit/checkout,readonly`,
      );
      expect(phaseArgs('measure')).toContain(
        `type=bind,source=${DATA},target=/audit/out`,
      );
      expect(phaseArgs('measure')).toContain(
        `type=bind,source=${CONFIG},target=/audit/discovery.json,readonly`,
      );
      expect(underRoot().map((k) => [k, fake.files.get(k)])).toEqual(before);
      expect(fake.files.has(path.join(DATA, 'measurement.json'))).toBe(false);
    });

    it('installs with the package manager the discovery names', async () => {
      // Act
      await measure();

      // Assert
      expect(phaseArgs('install')!.slice(-2)).toEqual(['npm', 'ci']);
    });

    it('exits 2 with a sentence when there is no Docker, having started nothing', async () => {
      // Arrange
      fake.spawn.mockImplementation(() => ({
        status: null,
        error: new Error('spawnSync docker ENOENT'),
      }));

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 2');

      expect(logged()).toContain(
        'level 2 runs the audited repository only inside a container, and Docker is not available here (spawnSync docker ENOENT): nothing was run',
      );
      expect(fake.spawn).toHaveBeenCalledTimes(1);
    });

    it('exits 2 when the Docker daemon does not answer', async () => {
      // Arrange
      fake.spawn.mockImplementation(
        docker((args) =>
          args[0] === 'version'
            ? { status: 1, stdout: '', stderr: 'Cannot connect to the Docker daemon\n' }
            : undefined,
        ),
      );

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 2');

      expect(logged()).toContain('(Cannot connect to the Docker daemon)');
    });

    it('exits 2 when Sandcastle’s image, which the audit image is built on, is missing', async () => {
      // Arrange
      fake.spawn.mockImplementation(
        docker((args) =>
          args[0] === 'image' ? { status: 1, stdout: '', stderr: '' } : undefined,
        ),
      );

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 2');

      expect(logged()).toMatch(
        /built on Sandcastle's, sandcastle:[a-z0-9_.-]+, which this machine does not have/,
      );
      expect(dockerCalls()).toEqual(['version --format', 'image inspect']);
    });

    it('tells the measure phase why the install failed, and still measures', async () => {
      // Arrange
      fake.spawn.mockImplementation(
        docker((args) => (phaseName(args) === 'install' ? { status: 1 } : undefined)),
      );

      // Act
      await measure();

      // Assert
      expect(phaseArgs('measure')!.slice(-2)).toEqual([
        '--install-failed',
        'Its install (npm ci) exited 1',
      ]);
      expect(logged()).toContain(
        'Its install (npm ci) exited 1; its suites are left unmeasured',
      );
    });

    it('installs nothing when no workspace’s runner is vitest', async () => {
      // Arrange
      seedCheckout({
        ...DISCOVERY,
        tests: [{ workspace: '.', runner: 'jest', config: null, coverage: false }],
      });

      // Act
      await measure();

      // Assert
      expect(dockerCalls()).not.toContain('run install');
      expect(dockerCalls()).not.toContain('run proxy');
      expect(phaseArgs('measure')).not.toContain('--install-failed');
    });

    it('exits 1 naming the measure phase when it fails, after cleaning up', async () => {
      // Arrange
      fake.spawn.mockImplementation(
        docker((args) => (phaseName(args) === 'measure' ? { status: 124 } : undefined)),
      );

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain('the measure phase ran past its timeout');
      expect(dockerCalls().slice(-3)).toEqual(['rm --force', 'network rm', 'volume rm']);
    });

    it('exits 1 without installing when the copy fails, after cleaning up', async () => {
      // Arrange
      fake.spawn.mockImplementation(
        docker((args) => (phaseName(args) === 'prepare' ? { status: 1 } : undefined)),
      );

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain('copying the checkout into the container exited 1');
      expect(dockerCalls()).not.toContain('run install');
      expect(dockerCalls().slice(-3)).toEqual(['rm --force', 'network rm', 'volume rm']);
    });

    it('stays on the host when the container’s variable is set there without the image', async () => {
      // Arrange
      process.env.CENSUS_AUDIT_CONTAINER = '1';

      // Act
      try {
        await measure();
      } finally {
        delete process.env.CENSUS_AUDIT_CONTAINER;
      }

      // Assert
      expect(new Set(fake.spawn.mock.calls.map(([command]) => command))).toEqual(
        new Set(['docker']),
      );
    });
  });

  /**
   * Level 2 inside the audit container: census measures the installed copy, the
   * suites with the vitest its install laid out and fallow from the image.
   */
  describe('at level 2, inside the audit container', () => {
    const VITEST = there('node_modules/.bin/vitest');
    const SUMMARY = { [there('lib/a.ts')]: { lines: { covered: 3, total: 4 } } };

    /** vitest leaves its report and coverage, exiting 1 for a failing test; fallow prints JSON. */
    function insideTools(command: string, args: string[]) {
      if (command === 'fallow')
        return { status: 1, stdout: JSON.stringify(FALLOW_REPORT), stderr: '' };
      if (command !== VITEST)
        throw new Error(`${command} is not run inside the container`);
      const out = (name: string) =>
        args.find((a) => a.startsWith(`${name}=`))!.slice(name.length + 1);
      fake.files.set(out('--outputFile'), JSON.stringify({ numTotalTests: 5 }));
      const reports = out('--coverage.reportsDirectory');
      fake.files.set(
        path.join(reports, 'coverage-final.json'),
        JSON.stringify({ a: {} }),
      );
      fake.files.set(
        path.join(reports, 'coverage-summary.json'),
        JSON.stringify(SUMMARY),
      );
      return { status: 1, stdout: '', stderr: 'a test failed' };
    }

    const code = () => written().workspaces[0]!.dimensions.code;
    const calls = () =>
      fake.spawn.mock.calls as [string, string[], { timeout?: number }][];

    beforeEach(() => {
      process.env.CENSUS_AUDIT_CONTAINER = '1';
      fake.files.set('/etc/census-audit-image', '');
      fake.files.set(
        there('vitest.config.ts'),
        'export default { test: { coverage: { enabled: true } } };',
      );
      fake.files.set(VITEST, '');
      fake.files.set(
        there('node_modules/vitest/package.json'),
        JSON.stringify({ version: '4.2.0' }),
      );
      fake.spawn.mockImplementation(insideTools);
      audit('--config', CONFIG, '--level', '2', '--allow-dirty');
    });

    afterEach(() => {
      delete process.env.CENSUS_AUDIT_CONTAINER;
    });

    it('runs the suite with coverage, stopped past its timeout, then fallow from the image over the merged map', async () => {
      // Act
      await measure();

      // Assert
      expect(calls().map(([command]) => command)[0]).toBe(VITEST);
      expect(calls()[0]![1]).toEqual(
        expect.arrayContaining(['run', '--coverage.reporter=json']),
      );
      expect(calls()[0]![2].timeout).toBe(20 * 60_000);
      const fallow = calls().filter(([command]) => command === 'fallow');
      expect(fallow.length).toBeGreaterThan(0);
      for (const [, args] of fallow) expect(args).toContain('--no-cache');
      expect(fallow[0]![1]).toEqual(
        expect.arrayContaining([
          '--coverage',
          path.join(DATA, '.census', 'coverage-final.json'),
        ]),
      );
      expect(new Set(calls().map(([command]) => command))).toEqual(
        new Set([VITEST, 'fallow']),
      );
    });

    it('measures Code from the suite’s coverage though a test failed, at level 2, with the vitest it ran', async () => {
      // Arrange
      const { validateMeasurement } = await import('@/lib/validate.ts');

      // Act
      await measure();

      // Assert
      expect(validateMeasurement(written())).toEqual([]);
      expect(code()).toMatchObject({ state: 'measured' });
      expect(written()).toMatchObject({
        level: 2,
        pyramid: { unit: 5 },
        tools: { vitest: '4.2.0', fallow: '3.36.0' },
      });
    });

    it('leaves Code unmeasured with the install’s failure, running no suite and handing fallow no coverage', async () => {
      // Arrange
      audit(
        '--config',
        CONFIG,
        '--level',
        '2',
        '--allow-dirty',
        '--install-failed',
        'Its install (npm ci) exited 1',
      );

      // Act
      await measure();

      // Assert
      expect(code()).toEqual({
        dimension: 'code',
        state: 'unmeasured',
        reason: 'Its install (npm ci) exited 1',
      });
      expect(calls().map(([command]) => command)).not.toContain(VITEST);
      for (const [, args] of calls()) expect(args).not.toContain('--coverage');
    });

    it('leaves Code unmeasured, never a zero, when the suite runs past its timeout', async () => {
      // Arrange
      fake.spawn.mockImplementation((command: string, args: string[]) =>
        command === VITEST
          ? {
              status: null,
              signal: 'SIGKILL',
              error: Object.assign(new Error('spawnSync ETIMEDOUT'), {
                code: 'ETIMEDOUT',
              }),
              stdout: '',
              stderr: '',
            }
          : insideTools(command, args),
      );

      // Act
      await measure();

      // Assert
      expect(code()).toEqual({
        dimension: 'code',
        state: 'unmeasured',
        reason: 'Its suite ran past 20 minutes',
      });
      expect(written().pyramid.unit).toBe(0);
    });

    it('leaves Code unmeasured when the install left no vitest', async () => {
      // Arrange
      fake.files.delete(VITEST);

      // Act
      await measure();

      // Assert
      expect(code()).toMatchObject({
        state: 'unmeasured',
        reason: 'Its install left no vitest to run it with',
      });
    });

    it('leaves Code unmeasured, naming the runner, for a workspace whose runner is not vitest', async () => {
      // Arrange
      seedCheckout({
        ...DISCOVERY,
        tests: [
          { workspace: '.', runner: 'jest', config: 'jest.config.ts', coverage: true },
        ],
      });
      fake.files.set('/etc/census-audit-image', '');

      // Act
      await measure();

      // Assert
      expect(code()).toEqual({
        dimension: 'code',
        state: 'unmeasured',
        reason: 'Its runner is jest: level 2 runs vitest suites alone',
      });
      expect(calls().map(([command]) => command)).not.toContain(VITEST);
    });

    it('builds no Storybook, measures no layout shift and opens no route', async () => {
      // Act
      await measure();

      // Assert
      expect(written().workspaces[0]!.dimensions.visual).toMatchObject({
        state: 'unmeasured',
        reason: 'Level 2 builds no Storybook',
      });
      expect(calls().map(([command]) => command)).not.toContain('pnpm');
    });
  });

  describe('refuses before anything runs', () => {
    it.each(['3', '4'])(
      'level %s, which the audit container does not run',
      async (level) => {
        // Arrange
        audit('--config', CONFIG, '--level', level);

        // Act & Assert
        await expect(measure()).rejects.toThrow('exit 2');

        expect(logged()).toContain(
          `level ${level} is not built yet: the audit container runs level 2 alone`,
        );
        expect(fake.spawn).not.toHaveBeenCalled();
        expect(fake.git).toEqual([]);
      },
    );

    it('a --config its schema refuses, naming every problem', async () => {
      // Arrange
      fake.files.set(CONFIG, JSON.stringify({ ...DISCOVERY, commit: 'HEAD' }));

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain(`${CONFIG} has 1 problem(s)`);
      expect(logged()).toContain('commit: expected a 40-hex commit');
      expect(fake.spawn).not.toHaveBeenCalled();
    });

    it('a --config that is not JSON', async () => {
      // Arrange
      fake.files.set(CONFIG, '{ nope');

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain(`${CONFIG} is not JSON`);
      expect(fake.spawn).not.toHaveBeenCalled();
    });

    it('a --config that does not exist', async () => {
      // Arrange
      fake.files.delete(CONFIG);

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain(`--config ${CONFIG} does not exist`);
    });

    it('--config without --level', async () => {
      // Arrange
      audit('--config', CONFIG);

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain('--config needs --level <1-4>');
    });

    it('--level without --config', async () => {
      // Arrange
      audit('--level', '1');

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain('--level goes with --config <discovery.json>');
    });

    it('--config without --root and --out', async () => {
      // Arrange
      process.argv = [process.argv[0]!, 'vitest', '--config', CONFIG, '--level', '1'];

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain('--config needs --root <checkout> and --out <dir>');
    });

    it('a level that is not one', async () => {
      // Arrange
      audit('--config', CONFIG, '--level', '5');

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain('--level 5 is not a level: one of 1, 2, 3, 4');
    });

    it('--config with no file after it', async () => {
      // Arrange
      audit('--config', '--level', '1');

      // Act & Assert
      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain('--config needs a discovery.json');
    });
  });
});

/**
 * Level 1 over Python: radon, complexipy and vulture, pinned through uvx, read the
 * Python workspaces' tracked files from census's scratch directory. The tools'
 * answers are what they printed over the fixture repository
 * (`__tests__/fixtures/python/`), moved under ROOT and kept to the files each call
 * was handed, so a call over one workspace hears only of its files.
 */
const PY_FIXTURE_ROOT = '/tmp/census-python';
const { readFileSync: readActual } =
  await vi.importActual<typeof import('node:fs')>('node:fs');
const pyFixture = (name: string) =>
  readActual(
    path.join(import.meta.dirname, 'fixtures', 'python', name),
    'utf8',
  ).replaceAll(PY_FIXTURE_ROOT, ROOT);
const PY = {
  mi: pyFixture('radon-mi.json'),
  cc: pyFixture('radon-cc.json'),
  complexipy: pyFixture('complexipy.json'),
  vulture: pyFixture('vulture.txt'),
};

/** A Python workspace as census:discover writes it. */
const pyWorkspace = (
  name: string,
  wsPath: string,
  category: string,
  framework: string,
) => ({
  name,
  path: wsPath,
  language: 'py',
  category,
  framework,
  router: 'none',
});

/** census:discover's answer for a FastAPI backend and a library, no JavaScript. */
const PY_DISCOVERY = {
  ...DISCOVERY,
  repo: 'someone/api',
  languages: ['py'],
  language: null,
  packageManager: null,
  workspaces: [
    pyWorkspace('backend', 'backend', 'apps', 'fastapi'),
    pyWorkspace('pkg', 'lib', 'packages', 'none'),
  ],
  tests: [{ workspace: 'backend', runner: 'pytest', config: null, coverage: false }],
  acceptance: { kind: 'none', specs: 0, paths: [] },
  missing: [],
};

/** The same backend beside a Next app, `web`, which holds a Python script of its own. */
const MIXED_DISCOVERY = {
  ...DISCOVERY,
  repo: 'someone/stack',
  languages: ['ts', 'py'],
  workspaces: [
    {
      name: 'web',
      path: 'web',
      language: 'ts',
      category: 'apps',
      framework: 'next',
      router: 'app',
    },
    pyWorkspace('backend', 'backend', 'apps', 'fastapi'),
  ],
};

const PY_SOURCES: Record<string, string> = {
  'backend/pyproject.toml': '[project]\nname = "backend"\n',
  'backend/app/broken.py': 'def oops(:\n',
  'backend/app/dead.py': 'import json\n\n\ndef nobody():\n    return 1\n',
  'backend/app/main.py': '',
  'backend/app/routes.py': 'from fastapi import FastAPI\n\napp = FastAPI()\nLIMIT = 10\n',
  'backend/migrations/0001_initial.py': '',
  'lib/pyproject.toml': '[project]\nname = "pkg"\n',
  'lib/pkg/__init__.py': 'from .core import api\n',
  'lib/pkg/core.py': '',
  'web/package.json': '{"name":"web"}',
  'web/app/page.tsx': '',
  'web/scripts/seed.py': '',
};

function seedPython(discovery: unknown) {
  const tracked = Object.keys(PY_SOURCES);
  for (const [file, text] of Object.entries(PY_SOURCES))
    fake.files.set(there(file), text);
  fake.files.set(CONFIG, JSON.stringify(discovery));
  const under = (dir: string) => tracked.filter((f) => f.startsWith(`${dir}/`));
  fake.listed = {
    '.': tracked,
    '*.py': tracked.filter((f) => f.endsWith('.py')),
    backend: under('backend'),
    lib: under('lib'),
    web: under('web'),
    'web/app': under('web/app'),
  };
}

/** The tool's answer kept to the absolute paths it was handed. */
function heard(tool: string, args: string[]): string {
  const handed = new Set(args.filter((a) => a.startsWith(`${ROOT}/`)));
  if (tool === 'vulture')
    return PY.vulture
      .split('\n')
      .filter((line) => handed.has(line.split(':')[0]!))
      .join('\n');
  if (tool === 'complexipy')
    return JSON.stringify(
      (JSON.parse(PY.complexipy) as { path: string }[]).filter((f) => handed.has(f.path)),
    );
  const radon = JSON.parse(args[4] === 'mi' ? PY.mi : PY.cc) as Record<string, unknown>;
  return JSON.stringify(
    Object.fromEntries(Object.entries(radon).filter(([p]) => handed.has(p))),
  );
}

/** uvx answers as each tool does: complexipy into its --output file, vulture with exit 3. */
function spawnUvx(args: string[]) {
  const tool = args[3]!;
  if (tool === 'complexipy') {
    fake.files.set(args[args.indexOf('--output') + 1]!, heard(tool, args));
    return { status: 1, stdout: '', stderr: '' };
  }
  return { status: tool === 'vulture' ? 3 : 0, stdout: heard(tool, args), stderr: '' };
}

const NO_UVX = () => ({
  status: null,
  stdout: '',
  stderr: '',
  error: Object.assign(new Error('spawnSync uvx ENOENT'), { code: 'ENOENT' }),
});

describe('census:measure at level 1 over Python', () => {
  const argv = process.argv;
  const uvxCalls = () =>
    fake.spawn.mock.calls.filter(([command]) => command === 'uvx') as [
      string,
      string[],
      { cwd: string },
    ][];
  const handedTo = (tool: string) =>
    uvxCalls()
      .filter(([, args]) => args[3] === tool)
      .flatMap(([, args]) => args.filter((a) => a.startsWith(`${ROOT}/`)))
      .map((a) => a.slice(ROOT.length + 1));

  beforeEach(() => {
    vi.resetModules();
    fake.files.clear();
    fake.git.length = 0;
    fake.spawn.mockReset().mockImplementation((command: string, args: string[]) => {
      if (command === 'uvx') return spawnUvx(args);
      return spawnTools(command);
    });
    seedPython(PY_DISCOVERY);
    audit('--config', CONFIG, '--level', '1', '--allow-dirty');
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
  });

  describe('in a Python-only repository', () => {
    it('spawns only git and the three tools pinned through uvx, never python, pip, pytest, npx or pnpm', async () => {
      // Act
      await measure();

      const commands = fake.spawn.mock.calls.map(([command, args]) =>
        [command, ...(args as string[]).slice(0, 4)].join(' '),
      );

      // Assert
      expect(new Set(commands)).toEqual(
        new Set([
          'uvx --no-config --from radon==6.0.1 radon',
          'uvx --no-config --from complexipy==9.0.0 complexipy',
          'uvx --no-config --from vulture==2.16 vulture',
        ]),
      );
      expect(commands).toHaveLength(4);
      expect(new Set(fake.git.map((args) => args[0]))).toEqual(
        new Set(['ls-files', 'rev-parse']),
      );
    });

    it('hands each tool every tracked .py file of the Python workspaces, none under an excluded directory', async () => {
      // Act
      await measure();

      const files = [
        'backend/app/broken.py',
        'backend/app/dead.py',
        'backend/app/main.py',
        'backend/app/routes.py',
        'lib/pkg/__init__.py',
        'lib/pkg/core.py',
      ];

      // Assert
      expect(handedTo('radon')).toEqual([...files, ...files]);
      expect(handedTo('complexipy')).toEqual(files);
      expect(handedTo('vulture')).toEqual(files);
    });

    it('runs every tool from the scratch directory, its output, cache and all, never under --root', async () => {
      // Arrange
      const before = underRoot().map((k) => [k, fake.files.get(k)]);

      // Act
      await measure();

      for (const [, args, options] of uvxCalls()) {
        expect(options.cwd.startsWith(`${DATA}/`)).toBe(true);
        for (const flag of ['--output', '--cache-dir'])
          if (args.includes(flag))
            expect(args[args.indexOf(flag) + 1]!.startsWith(`${DATA}/`)).toBe(true);
      }

      // Assert
      expect(underRoot().map((k) => [k, fake.files.get(k)])).toEqual(before);
    });

    it('writes a measurement the validator accepts, naming the three tools and node, and no fallow', async () => {
      // Arrange
      const { validateMeasurement } = await import('@/lib/validate.ts');

      // Act
      await measure();

      // Assert
      expect(validateMeasurement(written())).toEqual([]);
      expect(written().tools).toEqual({
        radon: '6.0.1',
        complexipy: '9.0.0',
        vulture: '2.16',
        node: process.versions.node,
      });
    });

    it('values a Python workspace: Code unmeasured by the level, Visual with no components, Health with no score', async () => {
      // Act
      await measure();

      // Assert
      expect(written().workspaces[0]).toEqual({
        name: 'backend',
        path: 'backend',
        category: 'apps',
        dimensions: {
          code: {
            dimension: 'code',
            state: 'unmeasured',
            reason: 'Level 1 runs no tests',
          },
          visual: {
            dimension: 'visual',
            state: 'not-applicable',
            reason: 'No components',
          },
          acceptance: {
            dimension: 'acceptance',
            state: 'unmeasured',
            reason: 'No acceptance suite',
          },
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
      });
    });

    it('files the Python findings as over-ceiling and dead-file gaps, under the workspace holding each', async () => {
      // Act
      await measure();

      // Assert
      expect(
        written()
          .gaps.filter((gap) => gap.dimension === 'health')
          .map((gap) => gap.id),
      ).toEqual([
        'over-ceiling:backend:app/main.py:unused_helper',
        'over-ceiling:backend:app/routes.py:Store.busy',
        'dead-file:backend:app/dead.py',
        'dead-file:lib:pkg/core.py',
      ]);
    });

    it('gives the repository no score, and its history point no Health headline', async () => {
      // Act
      await measure();

      const { deadCode, ...health } = written().health;

      // Assert
      expect(health).toEqual({
        penalties: [],
        dead: { files: 2, exports: 7, totalFiles: 5, totalExports: 9 },
        hotspots: [],
        refactorTargets: [],
      });
      // The lists hold what the counts say.
      expect(deadCode!.files.map((f) => f.path)).toEqual([
        'backend/app/dead.py',
        'lib/pkg/core.py',
      ]);
      expect(deadCode!.exports).toHaveLength(7);
      const history = JSON.parse(fake.files.get(path.join(DATA, 'history.json'))!) as {
        points: { dimensions: { health: number | null }; fallow: unknown }[];
      };
      expect(history.points.at(-1)!.dimensions.health).toBeNull();
      expect(history.points.at(-1)!.fallow).toEqual({ overCeiling: 2, deadFiles: 2 });
    });

    it('leaves the Python workspaces unmeasured, naming uvx, when it is not installed', async () => {
      // Arrange
      fake.spawn.mockImplementation((command: string) =>
        command === 'uvx' ? NO_UVX() : spawnTools(command),
      );

      // Act
      await measure();

      // Assert
      expect(written().workspaces.map((ws) => ws.dimensions.health)).toEqual([
        { dimension: 'health', state: 'unmeasured', reason: 'uvx is not installed' },
        { dimension: 'health', state: 'unmeasured', reason: 'uvx is not installed' },
      ]);
      expect(Object.keys(written().tools)).toEqual(['node']);
      expect(uvxCalls()).toHaveLength(1);
    });
  });

  describe('in a mixed repository', () => {
    beforeEach(() => {
      seedPython(MIXED_DISCOVERY);
    });

    it('runs fallow and the three Python tools, the Python ones over the Python workspace alone', async () => {
      // Act
      await measure();

      const commands = new Set(
        fake.spawn.mock.calls.map(([command, args]) =>
          [command, ...(args as string[]).slice(0, command === 'uvx' ? 4 : 2)].join(' '),
        ),
      );

      // Assert
      expect(commands).toEqual(
        new Set([
          'npx -y fallow@3.36.0',
          'uvx --no-config --from radon==6.0.1 radon',
          'uvx --no-config --from complexipy==9.0.0 complexipy',
          'uvx --no-config --from vulture==2.16 vulture',
        ]),
      );
      expect(handedTo('vulture')).toEqual([
        'backend/app/broken.py',
        'backend/app/dead.py',
        'backend/app/main.py',
        'backend/app/routes.py',
      ]);
      expect(Object.keys(written().tools)).toEqual([
        'fallow',
        'radon',
        'complexipy',
        'vulture',
        'node',
      ]);
    });

    it('keeps fallow’s score for the repository and adds the Python dead code to its counts', async () => {
      // Act
      await measure();

      // Assert
      expect(written().health).toMatchObject({
        score: HEALTH.score,
        grade: HEALTH.grade,
        dead: { files: HEALTH.dead.files + 1, exports: HEALTH.dead.exports + 5 },
      });
    });

    it('values the JS workspace by fallow and the Python one by the Python tools', async () => {
      // Act
      await measure();

      const [web, backend] = written().workspaces;

      // Assert
      expect(web!.dimensions.health).toEqual({
        dimension: 'health',
        state: 'not-applicable',
        reason: 'No source file for fallow to score',
      });
      expect(web!.dimensions.visual).toMatchObject({ state: 'unmeasured' });
      expect(backend!.dimensions.health).toMatchObject({
        state: 'measured',
        overCeiling: 2,
      });
      expect(backend!.dimensions.visual).toEqual({
        dimension: 'visual',
        state: 'not-applicable',
        reason: 'No components',
      });
    });

    it('still measures the JS workspace with fallow when uvx is not installed', async () => {
      // Arrange
      fake.spawn.mockImplementation((command: string) =>
        command === 'uvx' ? NO_UVX() : spawnTools(command),
      );

      // Act
      await measure();

      // Assert
      expect(written().health).toMatchObject({ score: HEALTH.score, dead: HEALTH.dead });
      expect(written().workspaces[1]!.dimensions.health).toEqual({
        dimension: 'health',
        state: 'unmeasured',
        reason: 'uvx is not installed',
      });
      expect(Object.keys(written().tools)).toEqual(['fallow', 'node']);
    });
  });
});
