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
 * `pnpm census:report`: the script that reads an audit's measurement and
 * discovery and a verdict, and writes the report. What it lays out lives in
 * `lib/report.ts`, which has its own tests and runs for real here; what is left
 * is the wiring: that it refuses a verdict or a report inside this repository,
 * reads the three files and writes the one, and writes nothing when it refuses.
 *
 * So the disk (`node:fs`) and git (`node:child_process`) are in memory.
 */
const { fake } = vi.hoisted(() => ({
  fake: {
    /** Absolute path → contents. */
    files: new Map<string, string>(),
    /** Every file the script read. */
    read: [] as string[],
    /** Absolute path → what the script wrote. */
    written: new Map<string, string>(),
    /** Symlinks: absolute path → where it really is. */
    links: new Map<string, string>(),
    /** Every command spawned, with its args and cwd. */
    spawned: [] as { command: string; args: string[]; cwd: string }[],
    toplevel: '/src/acceptance-gate' as string | null,
    /** Whether writing fails, as it does when --out's directory does not exist. */
    unwritable: false,
  },
}));

vi.mock('node:fs', () => ({
  existsSync: (p: string) =>
    fake.links.has(p) ||
    fake.files.has(p) ||
    [...fake.files.keys()].some((k) => k.startsWith(`${p}/`)),
  readFileSync: (p: string) => {
    fake.read.push(p);
    const text = fake.files.get(p);
    if (text === undefined) throw new Error(`ENOENT: ${p}`);
    return text;
  },
  realpathSync: (p: string) => fake.links.get(p) ?? p,
  writeFileSync: (p: string, text: string) => {
    if (fake.unwritable) throw new Error(`ENOENT: ${p}`);
    fake.written.set(p, text);
  },
}));

vi.mock('node:child_process', () => ({
  execFileSync: (command: string, args: string[], opts: { cwd: string }) => {
    fake.spawned.push({ command, args, cwd: opts.cwd });
    if (command !== 'git' || fake.toplevel === null)
      throw new Error('not a git checkout');
    return `${fake.toplevel}\n`;
  },
}));

const SCRIPT = '../scripts/report.mjs';
const REPO = '/src/acceptance-gate';
const DATA = '/owner/audits/landing';
const VERDICT = '/owner/verdicts/landing.md';
const OUT = '/owner/reports/landing.md';
const COMMIT = '0123456789abcdef0123456789abcdef01234567';

const DISCOVERY = {
  schema: 1,
  repo: 'someone/landing',
  commit: COMMIT,
  language: 'ts',
  node: null,
  packageManager: { name: 'npm', from: 'lockfile' },
  monorepo: { tool: 'none', workspaces: 'none' },
  workspaces: [
    { name: 'landing', path: '.', category: 'apps', framework: 'next', router: 'app' },
  ],
  tests: [],
  storybook: null,
  acceptance: { kind: 'gherkin', specs: 3, paths: ['features'] },
  scaffolding: [],
  missing: [{ field: 'node', why: 'No .nvmrc, .node-version or engines.node' }],
};

const VERDICT_TEXT = `---
top:
  - route-state-missing:.:/:loading
limits:
  - It runs nothing of the repository.
---
# Landing can be built on.
`;

async function seed() {
  const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
  const measurement = fs.readFileSync(
    path.resolve(import.meta.dirname, '..', 'fixtures', 'level-1', 'measurement.json'),
    'utf8',
  );
  fake.files.set(path.join(DATA, 'measurement.json'), measurement);
  fake.files.set(path.join(DATA, 'discovery.json'), JSON.stringify(DISCOVERY));
  fake.files.set(VERDICT, VERDICT_TEXT);
}

async function run(...args: string[]): Promise<void> {
  process.argv = [process.argv[0]!, SCRIPT, ...args];
  const { main } = (await import(SCRIPT)) as { main: () => void };
  main();
}

const FLAGS = ['--data', DATA, '--verdict', VERDICT, '--out', OUT];

describe('census:report', () => {
  const argv = process.argv;
  let stderr: MockInstance<typeof process.stderr.write>;
  const logged = () => stderr.mock.calls.map(([line]) => String(line)).join('');

  beforeEach(async () => {
    fake.files.clear();
    fake.written.clear();
    fake.links.clear();
    fake.read.length = 0;
    fake.spawned.length = 0;
    fake.toplevel = REPO;
    fake.unwritable = false;
    await seed();
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
  });

  it('runs nothing when imported', async () => {
    // Arrange, Act
    await import(SCRIPT);

    // Assert
    expect(fake.spawned).toEqual([]);
    expect(fake.read).toEqual([]);
    expect(fake.written.size).toBe(0);
  });

  it('writes the report to --out, led by the verdict, reading only the three files', async () => {
    // Arrange: the defaults seed a level-1 measurement, its discovery and a verdict.

    // Act
    await run(...FLAGS);

    // Assert
    expect([...fake.written.keys()]).toEqual([OUT]);
    const report = fake.written.get(OUT)!;
    expect(report.startsWith('# Landing can be built on.\n\n## Priorities')).toBe(true);
    expect(report).toContain('### UI states (1)');
    expect(report).toContain('- It runs nothing of the repository.');
    expect(new Set(fake.read)).toEqual(
      new Set([
        path.join(DATA, 'measurement.json'),
        path.join(DATA, 'discovery.json'),
        VERDICT,
      ]),
    );
    expect(logged()).toContain(`wrote ${OUT}`);
  });

  it("asks git for this repository's root, from beside the script, and spawns nothing else", async () => {
    // Arrange: the defaults.

    // Act
    await run(...FLAGS);

    // Assert
    expect(fake.spawned).toEqual([
      {
        command: 'git',
        args: ['rev-parse', '--show-toplevel'],
        cwd: path.resolve(import.meta.dirname, '..', 'scripts'),
      },
    ]);
  });

  it.each([
    ['an --out at the root of this repository', ['--out', `${REPO}/report.md`], '--out'],
    ['an --out deep inside it', ['--out', `${REPO}/apps/census/x/report.md`], '--out'],
    ['a --verdict inside it', ['--verdict', `${REPO}/verdict.md`], '--verdict'],
  ])('refuses %s, reading and writing nothing', async (_what, [flag, value], named) => {
    // Arrange
    const args = [...FLAGS];
    args[args.indexOf(flag!) + 1] = value!;

    // Act
    const act = run(...args);

    // Assert
    await expect(act).rejects.toThrow('exit 1');
    expect(logged()).toContain(`${named} ${value} is inside this repository`);
    expect(fake.read).toEqual([]);
    expect(fake.written.size).toBe(0);
  });

  it('refuses an --out that a symlink hides inside this repository', async () => {
    // Arrange
    fake.links.set('/owner/reports', `${REPO}/reports`);

    // Act
    const act = run(...FLAGS);

    // Assert
    await expect(act).rejects.toThrow('exit 1');
    expect(logged()).toContain(`--out ${OUT} is inside this repository`);
    expect(fake.written.size).toBe(0);
  });

  it('accepts a path beside the repository whose name only starts like it', async () => {
    // Arrange
    const out = `${REPO}-reports/landing.md`;
    const args = [...FLAGS];
    args[args.indexOf('--out') + 1] = out;

    // Act
    await run(...args);

    // Assert
    expect([...fake.written.keys()]).toEqual([out]);
  });

  it('refuses to run when git cannot name the repository root', async () => {
    // Arrange
    fake.toplevel = null;

    // Act
    const act = run(...FLAGS);

    // Assert
    await expect(act).rejects.toThrow('exit 1');
    expect(logged()).toContain("git cannot name this repository's root");
    expect(fake.written.size).toBe(0);
  });

  it('refuses an --out that is the verdict itself', async () => {
    // Arrange
    const args = [...FLAGS];
    args[args.indexOf('--out') + 1] = VERDICT;

    // Act
    const act = run(...args);

    // Assert
    await expect(act).rejects.toThrow('exit 1');
    expect(logged()).toContain('is the verdict itself');
    expect(fake.written.size).toBe(0);
  });

  it.each(['--data', '--verdict', '--out'])('requires %s', async (flag) => {
    // Arrange
    const args = [...FLAGS];
    args.splice(args.indexOf(flag), 2);

    // Act
    const act = run(...args);

    // Assert
    await expect(act).rejects.toThrow('exit 1');
    expect(logged()).toContain(`${flag} is required`);
  });

  it('writes nothing when the verdict names a gap the measurement does not have', async () => {
    // Arrange
    fake.files.set(VERDICT, VERDICT_TEXT.replace('/:loading', '/:error'));

    // Act
    const act = run(...FLAGS);

    // Assert
    await expect(act).rejects.toThrow('exit 1');
    expect(logged()).toContain(
      'nothing was written: top: names route-state-missing:.:/:error, which the measurement has no gap for',
    );
    expect(fake.written.size).toBe(0);
  });

  it('says so when --out cannot be written', async () => {
    // Arrange
    fake.unwritable = true;

    // Act
    const act = run(...FLAGS);

    // Assert
    await expect(act).rejects.toThrow('exit 1');
    expect(logged()).toContain(`cannot write ${OUT}: ENOENT`);
  });

  it.each([
    [
      'a missing discovery',
      () => fake.files.delete(path.join(DATA, 'discovery.json')),
      'cannot read',
    ],
    [
      'a measurement that is not JSON',
      () => fake.files.set(path.join(DATA, 'measurement.json'), '{'),
      'is not JSON',
    ],
    [
      'a discovery its schema refuses',
      () =>
        fake.files.set(
          path.join(DATA, 'discovery.json'),
          JSON.stringify({ ...DISCOVERY, schema: 2 }),
        ),
      'discovery.json fails its schema:\n  schema:',
    ],
  ])('writes nothing on %s', async (_what, break_, said) => {
    // Arrange
    break_();

    // Act
    const act = run(...FLAGS);

    // Assert
    await expect(act).rejects.toThrow('exit 1');
    expect(logged()).toContain(said);
    expect(fake.written.size).toBe(0);
  });
});
