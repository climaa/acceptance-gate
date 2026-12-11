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
 * spawns (git and the pinned fallow, nothing else), what it writes (nothing
 * under --root) and what it refuses before anything runs.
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
      await measure();

      const commands = fake.spawn.mock.calls.map(([command, args]) => [
        command,
        ...(args as string[]).slice(0, 2),
      ]);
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
      const before = underRoot().map((k) => [k, fake.files.get(k)]);

      await measure();

      expect(underRoot().map((k) => [k, fake.files.get(k)])).toEqual(before);
    });

    it('writes a measurement the validator accepts, with the discovery beside it, not a census.config.json', async () => {
      const { validateMeasurement } = await import('@/lib/validate.ts');

      await measure();

      expect(validateMeasurement(written())).toEqual([]);
      expect(JSON.parse(fake.files.get(CONFIG)!)).toEqual(DISCOVERY);
      expect(fake.files.has(path.join(DATA, 'census.config.json'))).toBe(false);
      expect(fake.files.has(path.join(DATA, 'history.json'))).toBe(true);
    });

    it('names its level, the discovery’s repo, commit and missing fields, fallow and node only, and an acceptance-only pyramid', async () => {
      await measure();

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

    it('leaves Code and Visual unmeasured, naming the level, and credits the app with the discovered specs', async () => {
      await measure();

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
              state: 'measured',
              scenarios: 3,
              features: [],
            },
            health: expect.objectContaining({ dimension: 'health' }),
          },
        },
      ]);
    });

    it('still files a route with no loading state, read from the app’s file names', async () => {
      await measure();

      expect(
        written()
          .gaps.filter((gap) => gap.dimension !== 'health')
          .map((gap) => gap.id),
      ).toEqual(['unmeasured-workspace:.', 'route-state-missing:.:/:loading']);
    });

    it('files what fallow found as Health gaps, one per finding, by kind', async () => {
      await measure();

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
      await measure();

      expect(logged()).toMatch(/over-ceiling +1\n/);
      expect(logged()).toMatch(/cycle +1\n/);
      expect(logged()).toMatch(/acceptance-missing +0\n/);
    });

    it('records Code and Visual as null in the history, never 0', async () => {
      await measure();

      const history = JSON.parse(fake.files.get(path.join(DATA, 'history.json'))!) as {
        points: { dimensions: Record<string, number | null> }[];
      };
      expect(history.points.at(-1)!.dimensions).toMatchObject({
        code: null,
        visual: null,
      });
    });

    it('counts a Gherkin suite’s scenarios from its .feature text', async () => {
      seedCheckout({
        ...DISCOVERY,
        acceptance: { kind: 'gherkin', specs: 1, paths: ['features'] },
      });
      fake.files.set(
        there('features/home.feature'),
        'Feature: Home\n  Scenario: one\n    Given a\n  Scenario: two\n    Given b\n',
      );
      fake.listed['*.feature'] = ['features/home.feature'];

      await measure();

      expect(written().pyramid.acceptance).toBe(2);
    });

    it('leaves the app’s Acceptance unmeasured when the repository has no suite', async () => {
      seedCheckout({ ...DISCOVERY, acceptance: { kind: 'none', specs: 0, paths: [] } });

      await measure();

      expect(written().workspaces[0]!.dimensions.acceptance).toEqual({
        dimension: 'acceptance',
        state: 'unmeasured',
        reason: 'No acceptance suite',
      });
    });

    it('files the app as having no acceptance suite when the repository has none', async () => {
      seedCheckout({ ...DISCOVERY, acceptance: { kind: 'none', specs: 0, paths: [] } });

      await measure();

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

  describe('refuses before anything runs', () => {
    it.each(['2', '3'])('level %s, which needs the audit container', async (level) => {
      audit('--config', CONFIG, '--level', level);

      await expect(measure()).rejects.toThrow('exit 2');

      expect(logged()).toContain(
        `level ${level} runs only inside the audit container, which does not exist yet`,
      );
      expect(fake.spawn).not.toHaveBeenCalled();
      expect(fake.git).toEqual([]);
    });

    it('a --config its schema refuses, naming every problem', async () => {
      fake.files.set(CONFIG, JSON.stringify({ ...DISCOVERY, commit: 'HEAD' }));

      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain(`${CONFIG} has 1 problem(s)`);
      expect(logged()).toContain('commit: expected a 40-hex commit');
      expect(fake.spawn).not.toHaveBeenCalled();
    });

    it('a --config that is not JSON', async () => {
      fake.files.set(CONFIG, '{ nope');

      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain(`${CONFIG} is not JSON`);
      expect(fake.spawn).not.toHaveBeenCalled();
    });

    it('a --config that does not exist', async () => {
      fake.files.delete(CONFIG);

      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain(`--config ${CONFIG} does not exist`);
    });

    it('--config without --level', async () => {
      audit('--config', CONFIG);

      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain('--config needs --level <1-4>');
    });

    it('--level without --config', async () => {
      audit('--level', '1');

      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain('--level goes with --config <discovery.json>');
    });

    it('--config without --root and --out', async () => {
      process.argv = [process.argv[0]!, 'vitest', '--config', CONFIG, '--level', '1'];

      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain('--config needs --root <checkout> and --out <dir>');
    });

    it('a level that is not one', async () => {
      audit('--config', CONFIG, '--level', '5');

      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain('--level 5 is not a level: one of 1, 2, 3, 4');
    });

    it('--config with no file after it', async () => {
      audit('--config', '--level', '1');

      await expect(measure()).rejects.toThrow('exit 1');

      expect(logged()).toContain('--config needs a discovery.json');
    });
  });
});
