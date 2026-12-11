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
 * `pnpm census:discover`: the script that lists a checkout through git, reads its
 * files as text and writes `discovery.json` outside it. What it decides lives in
 * `lib/discover.ts`, which has its own tests and runs for real here; what is left
 * is the wiring: that git is the only command spawned, that nothing lands under
 * `--root`, and when it refuses or writes nothing.
 *
 * So the disk (`node:fs`) and git (`node:child_process`) are an in-memory
 * checkout. Nothing is spawned and nothing is written.
 */
const { fake } = vi.hoisted(() => ({
  fake: {
    /** Absolute path → contents of the checkout's files. */
    files: new Map<string, string>(),
    /** Absolute path → what the script wrote. */
    written: new Map<string, string>(),
    /** Directories the script created. */
    made: [] as string[],
    /** Symlinks: absolute path → where it really is. */
    links: new Map<string, string>(),
    /** Every command spawned, with its args and cwd. */
    spawned: [] as { command: string; args: string[]; cwd: string }[],
    git: {
      listed: [] as string[],
      commit: 'c'.repeat(40) as string | null,
      origin: 'git@github.com:someone/shop.git' as string | null,
    },
  },
}));

vi.mock('node:fs', () => ({
  existsSync: (p: string) =>
    fake.links.has(p) ||
    fake.files.has(p) ||
    [...fake.files.keys()].some((k) => k.startsWith(`${p}/`)),
  readFileSync: (p: string) => {
    const text = fake.files.get(p);
    if (text === undefined) throw new Error(`ENOENT: ${p}`);
    return text;
  },
  realpathSync: (p: string) => fake.links.get(p) ?? p,
  mkdirSync: (p: string) => {
    fake.made.push(p);
  },
  writeFileSync: (p: string, text: string) => {
    fake.written.set(p, text);
  },
}));

vi.mock('node:child_process', () => ({
  execFileSync: (command: string, args: string[], opts: { cwd: string }) => {
    fake.spawned.push({ command, args, cwd: opts.cwd });
    const asked = args.slice(2).join(' ');
    const answer = {
      'ls-files -z': fake.git.listed.map((f) => `${f}\0`).join(''),
      'rev-parse HEAD': fake.git.commit === null ? null : `${fake.git.commit}\n`,
      'remote get-url origin': fake.git.origin === null ? null : `${fake.git.origin}\n`,
    }[asked];
    if (answer === undefined || answer === null) throw new Error(`git ${asked} failed`);
    return answer;
  },
}));

const SCRIPT = '../scripts/discover.mjs';
const ROOT = '/work/shop';
const OUT = '/owner/audits/shop';
const DISCOVERY = path.join(OUT, 'discovery.json');

/** A checkout: a Vite app on npm, its files at `ROOT`. */
function seedCheckout(files: Record<string, string> = {}) {
  const tracked = {
    'package.json': JSON.stringify({ name: 'shop', devDependencies: { vite: '5' } }),
    'package-lock.json': '{}',
    'src/main.ts': '',
    ...files,
  };
  for (const [file, text] of Object.entries(tracked))
    fake.files.set(path.join(ROOT, file), text);
  fake.git.listed = Object.keys(tracked);
}

async function run(...args: string[]): Promise<void> {
  process.argv = [process.argv[0]!, SCRIPT, ...args];
  const { main } = (await import(SCRIPT)) as { main: () => void };
  main();
}

describe('census:discover', () => {
  const argv = process.argv;
  let stderr: MockInstance<typeof process.stderr.write>;
  const logged = () => stderr.mock.calls.map(([line]) => String(line)).join('');
  const underRoot = () =>
    [...fake.written.keys(), ...fake.made].filter(
      (p) => p === ROOT || p.startsWith(`${ROOT}/`),
    );

  beforeEach(() => {
    fake.files.clear();
    fake.written.clear();
    fake.links.clear();
    fake.made.length = 0;
    fake.spawned.length = 0;
    fake.git.commit = 'c'.repeat(40);
    fake.git.origin = 'git@github.com:someone/shop.git';
    seedCheckout();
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
    expect(fake.written.size).toBe(0);
  });

  it('writes discovery.json under --out, from what git lists and the files say', async () => {
    // Arrange: the defaults seed a Vite app on npm.

    // Act
    await run('--root', ROOT, '--out', OUT);

    // Assert
    expect([...fake.written.keys()]).toEqual([DISCOVERY]);
    expect(JSON.parse(fake.written.get(DISCOVERY)!)).toMatchObject({
      schema: 1,
      repo: 'someone/shop',
      commit: 'c'.repeat(40),
      packageManager: { name: 'npm', from: 'lockfile' },
      workspaces: [{ name: 'shop', path: '.', framework: 'vite' }],
    });
    expect(fake.written.get(DISCOVERY)!.endsWith('}\n')).toBe(true);
  });

  it('spawns only git, in the checkout, with its fsmonitor hook off', async () => {
    // Arrange: the defaults.

    // Act
    await run('--root', ROOT, '--out', OUT);

    // Assert
    expect(fake.spawned.map((s) => [s.command, s.cwd, ...s.args])).toEqual([
      ['git', ROOT, '-c', 'core.fsmonitor=false', 'ls-files', '-z'],
      ['git', ROOT, '-c', 'core.fsmonitor=false', 'rev-parse', 'HEAD'],
      ['git', ROOT, '-c', 'core.fsmonitor=false', 'remote', 'get-url', 'origin'],
    ]);
  });

  it('writes nothing under --root', async () => {
    // Arrange: the defaults.

    // Act
    await run('--root', ROOT, '--out', OUT);

    // Assert
    expect(underRoot()).toEqual([]);
    expect(fake.made).toEqual([OUT]);
  });

  it('names no repo when origin is not on GitHub, or there is none', async () => {
    // Arrange
    fake.git.origin = null;

    // Act
    await run('--root', ROOT, '--out', OUT);

    // Assert
    const discovery = JSON.parse(fake.written.get(DISCOVERY)!);
    expect(discovery.repo).toBeNull();
    expect(discovery.missing).toContainEqual({
      field: 'repo',
      why: 'The origin remote is not a GitHub repository',
    });
  });

  it.each([
    ['the checkout itself', ROOT],
    ['a directory in it', `${ROOT}/.discovery`],
  ])('refuses an --out that is %s, spawning and writing nothing', async (_what, out) => {
    // Arrange: the defaults.

    // Act
    const running = run('--root', ROOT, '--out', out);

    // Assert
    await expect(running).rejects.toThrow('exit 1');
    expect(logged()).toContain('is inside --root');
    expect(fake.spawned).toEqual([]);
    expect(fake.written.size).toBe(0);
  });

  it('refuses an --out whose parent is a link into the checkout', async () => {
    // Arrange
    fake.links.set('/owner/link', `${ROOT}/hidden`);

    // Act
    const running = run('--root', ROOT, '--out', '/owner/link/out');

    // Assert
    await expect(running).rejects.toThrow('exit 1');
    expect(fake.written.size).toBe(0);
  });

  it('takes an --out beside the checkout whose name only starts like it', async () => {
    // Arrange: `/work/shop-audit` shares a prefix with `/work/shop`, not a parent.

    // Act
    await run('--root', ROOT, '--out', `${ROOT}-audit`);

    // Assert
    expect([...fake.written.keys()]).toEqual([`${ROOT}-audit/discovery.json`]);
  });

  it.each([
    ['no flag', []],
    ['--root alone', ['--root', ROOT]],
    ['--out alone', ['--out', OUT]],
    ['a flag with no value', ['--root', '--out', OUT]],
  ])('exits 1 on %s, naming both flags', async (_what, args) => {
    // Arrange: the defaults.

    // Act
    const running = run(...args);

    // Assert
    await expect(running).rejects.toThrow('exit 1');
    expect(logged()).toContain('census:discover --root <checkout> --out <dir>');
    expect(fake.spawned).toEqual([]);
  });

  it('exits 2 and writes nothing for a repository with none of its three languages', async () => {
    // Arrange: a package.json with no script, and Python with no manifest.
    fake.git.listed = ['package.json', 'main.py'];

    // Act
    const running = run('--root', ROOT, '--out', OUT);

    // Assert
    await expect(running).rejects.toThrow('exit 2');
    expect(logged()).toContain(
      'out of scope: No JavaScript or TypeScript beside a package.json, and no Python beside a pyproject.toml, setup.py or setup.cfg: only JavaScript, TypeScript and Python repositories are measured',
    );
    expect(fake.written.size).toBe(0);
    expect(fake.made).toEqual([]);
  });

  it('exits 1 when --root is not a git checkout with a commit', async () => {
    // Arrange
    fake.git.commit = null;

    // Act
    const running = run('--root', ROOT, '--out', OUT);

    // Assert
    await expect(running).rejects.toThrow('exit 1');
    expect(logged()).toContain('is not a git checkout with a commit');
    expect(fake.written.size).toBe(0);
  });

  it('writes nothing when the discovery fails its schema, naming the path', async () => {
    // Arrange
    fake.git.commit = 'not-a-sha';

    // Act
    const running = run('--root', ROOT, '--out', OUT);

    // Assert
    await expect(running).rejects.toThrow('exit 1');
    expect(logged()).toContain('commit: expected a 40-hex commit');
    expect(fake.written.size).toBe(0);
  });
});
