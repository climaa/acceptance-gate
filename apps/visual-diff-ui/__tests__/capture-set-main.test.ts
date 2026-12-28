import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../scripts/capture-set.mjs';
import { SetsFileSchema } from '../lib/summary';

/**
 * `main()` run in this process, against a differ of the test's own.
 *
 * In process, because a child process is not seen by the coverage. The script
 * loads its differ by path from `--differ`, through that directory's
 * `package.json` `exports`, so each case writes a directory with a fake
 * `./commands` and `./ledger` and points the script at it. A fresh directory per
 * case is also a fresh module: node caches an import by its URL.
 *
 * `process.exit` is stubbed to throw, as the real one never returns, and
 * `process.stdout.write` to collect the log the run panel would show.
 */

/** What the stubbed `process.exit` throws, carrying the code it was called with. */
class Exit extends Error {
  constructor(readonly code: number | string | null | undefined) {
    super(`process.exit(${String(code)})`);
  }
}

/** A shot as the fake differ's capture returns it; `bytes` as a plain array. */
interface FakeShot {
  key: string;
  bytes?: number[];
  bucket?: string;
  ledger?: { key: string } | null;
  ledgerWarning?: string | null;
}

interface Scenario {
  shots?: FakeShot[];
  drift?: string[];
  result?: { message: string; exitCode: number };
}

const temporaryDirs: string[] = [];
let log: string[] = [];

/** A temporary directory, real-pathed: on macOS the temporary folder is a symlink. */
function tempDir(prefix: string): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  temporaryDirs.push(dir);

  return dir;
}

const SUMMARY = path.join('packages', 'visual-diff', '.visual-diff', 'summary.json');

/**
 * A differ whose `check` calls the capture it is handed with one variant per shot,
 * writes its summary under the root through the `fs` it is handed, and returns
 * the scenario's result. Its ledger names a sidecar after the ledger's key.
 */
function fakeDiffer({
  shots = [],
  drift = [],
  result = { message: 'check: passed', exitCode: 0 },
}: Scenario = {}): string {
  const dir = tempDir('vd-capture-main-differ-');
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({
      exports: { './commands': './commands.mjs', './ledger': './ledger.mjs' },
    }),
  );
  fs.writeFileSync(
    path.join(dir, 'commands.mjs'),
    `import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const shots = ${JSON.stringify(shots)};

export const defaultDeps = () => ({
  fs: { mkdir, writeFile },
  capture: async () => ({
    captures: shots.map((shot) => ({
      ...shot,
      bytes: shot.bytes ? new Uint8Array(shot.bytes) : undefined,
    })),
  }),
});

export async function check(deps, { rootDir }) {
  await deps.capture({ variants: shots.map((shot) => shot.key) });
  const summary = join(rootDir, ${JSON.stringify(SUMMARY)});
  await deps.fs.mkdir(dirname(summary), { recursive: true });
  await deps.fs.writeFile(summary, '{}');

  return ${JSON.stringify(result)};
}
`,
  );
  fs.writeFileSync(
    path.join(dir, 'ledger.mjs'),
    `export const ledgerFile = (ledger) => ({
  name: \`\${ledger.key}.ledger.json\`,
  text: JSON.stringify(ledger),
});
export const themeDrift = () => ${JSON.stringify(drift)};
`,
  );

  return dir;
}

/** The four flags, around a served root and a data directory of their own. */
function setup(scenario?: Scenario) {
  const rootDir = tempDir('vd-capture-main-root-');
  const dataDir = tempDir('vd-capture-main-data-');
  const differDir = fakeDiffer(scenario);
  const argv = (label = 'main-2026-12-28') => [
    '--root',
    rootDir,
    '--differ',
    differDir,
    '--data-dir',
    dataDir,
    '--label',
    label,
  ];

  return { rootDir, dataDir, differDir, argv };
}

/** `main` to its end: the code it exited with, or what it threw instead. */
async function run(argv: string[]): Promise<number | string | null | undefined> {
  try {
    await main(argv);
  } catch (error) {
    if (error instanceof Exit) return error.code;
    throw error;
  }
  throw new Error('main returned without calling process.exit');
}

const registry = (dataDir: string) =>
  SetsFileSchema.parse(
    JSON.parse(fs.readFileSync(path.join(dataDir, 'sets.json'), 'utf8')),
  );

/** Every file under `dir`, relative to it, sorted. */
const filesUnder = (dir: string) =>
  (fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[])
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort();

const key = (story: string) => `atoms__desktop__light__${story}`;

beforeEach(() => {
  log = [];
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new Exit(code);
  });
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    log.push(String(chunk));
    return true;
  });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const dir of temporaryDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('main() without the flags it needs', () => {
  it('says which it needs and exits 2 before any differ is loaded', async () => {
    // Arrange: a differ that leaves a mark the moment it is imported.
    const differDir = fakeDiffer();
    const marker = path.join(differDir, 'loaded');
    fs.appendFileSync(
      path.join(differDir, 'commands.mjs'),
      `\nimport { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker)}, '');\n`,
    );

    // Act
    const code = await run(['--differ', differDir, '--root', differDir]);

    // Assert
    expect({ code, log, loaded: fs.existsSync(marker) }).toEqual({
      code: 2,
      log: ['capture-set: needs --root, --differ, --data-dir and --label\n'],
      loaded: false,
    });
  });
});

describe('main() capturing a set', () => {
  it('writes one PNG per shot, its ledger sidecars and the row', async () => {
    // Arrange
    const shots = [
      { key: key('atoms-button--primary'), bytes: [1, 2, 3], ledger: { key: 'b' } },
      { key: key('atoms-badge--default'), bytes: [4, 5] },
    ];
    const { dataDir, argv } = setup({ shots });

    // Act
    const code = await run([...argv(), '--sha', 'abc1234', '--branch', 'main']);

    // Assert
    const setDir = path.join(dataDir, 'sets', 'main-2026-12-28');
    expect(code).toBe(0);
    expect(filesUnder(setDir)).toEqual([
      `${key('atoms-badge--default')}.png`,
      `${key('atoms-button--primary')}.png`,
      'b.ledger.json',
    ]);
    expect([
      ...fs.readFileSync(path.join(setDir, `${key('atoms-button--primary')}.png`)),
    ]).toEqual([1, 2, 3]);
    expect(
      JSON.parse(fs.readFileSync(path.join(setDir, 'b.ledger.json'), 'utf8')),
    ).toEqual({ key: 'b' });
    expect(registry(dataDir).sets).toEqual([
      {
        label: 'main-2026-12-28',
        sha: 'abc1234',
        branch: 'main',
        capturedAt: '2026-12-28',
        stories: 2,
      },
    ]);
  });

  it('logs the capture, each ledger warning and what it wrote', async () => {
    // Arrange
    const shots = [
      {
        key: key('atoms-button--primary'),
        bytes: [1],
        ledgerWarning: 'token ledger not recorded: x',
      },
    ];
    const { argv } = setup({ shots, drift: ['light and dark differ'] });

    // Act
    await run(argv());

    // Assert
    expect(log).toEqual([
      'capturing 1 variant(s)\n',
      `warning: ${key('atoms-button--primary')}: token ledger not recorded: x\n`,
      'warning: light and dark differ\n',
      'wrote sets/main-2026-12-28 — 1 shot(s)\n',
      'check: passed\n',
    ]);
  });

  it('neither writes nor counts a shot without bytes', async () => {
    // Arrange
    const shots = [
      { key: key('atoms-button--primary'), bytes: [1] },
      { key: key('gone') },
    ];
    const { dataDir, argv } = setup({ shots });

    // Act
    await run(argv());

    // Assert
    expect(filesUnder(path.join(dataDir, 'sets', 'main-2026-12-28'))).toEqual([
      `${key('atoms-button--primary')}.png`,
    ]);
    expect(registry(dataDir).sets[0]?.stories).toBe(1);
  });

  it('writes an errored shot that has bytes, and the log counts it', async () => {
    // Arrange
    const shots = [
      { key: key('atoms-button--primary'), bytes: [1] },
      { key: key('atoms-broken--default'), bytes: [2], bucket: 'errored' },
    ];
    const { dataDir, argv } = setup({ shots });

    // Act
    await run(argv());

    // Assert
    expect(filesUnder(path.join(dataDir, 'sets', 'main-2026-12-28'))).toContain(
      `${key('atoms-broken--default')}.png`,
    );
    expect(registry(dataDir).sets[0]?.stories).toBe(2);
    expect(log).toContain('wrote sets/main-2026-12-28 — 2 shot(s), 1 errored\n');
  });
});

describe('main() and the registry already there', () => {
  it('replaces the label it captures again, newest first, and keeps the rest', async () => {
    // Arrange
    const { dataDir, argv } = setup({ shots: [{ key: key('a'), bytes: [1] }] });
    const old = (label: string) => ({
      label,
      sha: 'old',
      branch: 'main',
      capturedAt: '2026-01-01',
      stories: 9,
    });
    fs.writeFileSync(
      path.join(dataDir, 'sets.json'),
      JSON.stringify({ isSample: false, sets: [old('b'), old('a'), old('c')] }),
    );

    // Act
    await run(argv('a'));

    // Assert
    const after = registry(dataDir);
    expect(after.isSample).toBe(false);
    expect(after.sets.map((set) => [set.label, set.sha, set.stories])).toEqual([
      ['a', 'unknown', 1],
      ['b', 'old', 9],
      ['c', 'old', 9],
    ]);
  });

  it('stops on a sets.json it cannot parse, and leaves it as it was', async () => {
    // Arrange
    const { dataDir, argv } = setup({ shots: [{ key: key('a'), bytes: [1] }] });
    const registryPath = path.join(dataDir, 'sets.json');
    fs.writeFileSync(registryPath, '{"sets": [');

    // Act
    const running = run(argv());

    // Assert
    await expect(running).rejects.toThrow(SyntaxError);
    expect(fs.readFileSync(registryPath, 'utf8')).toBe('{"sets": [');
    expect(log).not.toContain('check: passed\n');
  });
});

describe("main() and check's own writes (FR-V4)", () => {
  it('moves them into <dataDir>/artifacts/ and writes nothing under the root', async () => {
    // Arrange
    const { rootDir, dataDir, argv } = setup();

    // Act
    await run(argv());

    // Assert
    expect(filesUnder(rootDir)).toEqual([]);
    expect(filesUnder(path.join(dataDir, 'artifacts'))).toEqual([SUMMARY]);
  });
});

describe("main() and check's verdict", () => {
  it.each([
    ['a pass', { message: 'check: 3 unchanged', exitCode: 0 }],
    ['a failure', { message: 'check: 1 changed', exitCode: 1 }],
  ])('logs the message and exits with the code, for %s', async (_, result) => {
    // Arrange
    const { argv } = setup({ result });

    // Act
    const code = await run(argv());

    // Assert
    expect(code).toBe(result.exitCode);
    expect(log.at(-1)).toBe(`${result.message}\n`);
  });
});
