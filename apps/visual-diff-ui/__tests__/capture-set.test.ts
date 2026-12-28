import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Readable } from 'node:stream';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as ownLedger from '@gate/visual-diff/ledger';
import {
  buildSet,
  checkOptions,
  confineWrites,
  filtersOf,
  themesOf,
  isDirty,
  ledgerOutputs,
  loadDiffer,
  parseArgs,
  requiredArgs,
} from '../scripts/capture-set.mjs';
import { SetsFileSchema } from '../lib/summary';

/**
 * The argv seam, run from both ends.
 *
 * `lib/runner.ts` builds an argv and spawns `scripts/capture-set.mjs` with it —
 * through `docker run` from a developer's machine, directly when the console is
 * already on the pinned image. Until now both ends were asserted and neither was
 * ever run against the other: `runner.test.ts` mocks `spawn` and stops at the
 * strings, and the script could not be imported at all, because `check` reaches
 * for a browser and the pinned image at module scope.
 *
 * That is the gap `--dirty` lived in. The runner sent `--dirty false`, the script
 * read any `--dirty` as a switch, and `false` is a non-empty string — so every
 * real capture recorded a clean tree while both suites stayed green. Two correct
 * halves and no test that put them together.
 *
 * The cases below take the argv `lib/runner.ts` ACTUALLY emits — through the same
 * spawn mock that pins it, not a copy of it — and hand it to the real parser. No
 * string is written twice, so a flag renamed on either side fails here.
 */

const REPO_ROOT = path.resolve(process.cwd(), '..', '..');
const SCRIPT = path.join(process.cwd(), 'scripts', 'capture-set.mjs');

/**
 * Refresh the index before any 2 s-bounded call, outside that bound.
 *
 * The runner reads provenance through `describeCheckout`, whose `git` calls are
 * killed after 2 s. In the pre-push gate's fresh clone the first
 * `git status --porcelain` refreshes the whole index, and under the gate's own
 * `test` load that has taken longer — null provenance, `--dirty` missing from
 * the argv, a correct tree refused. The production bound stays right for a
 * request path; the cold index is this suite's to warm. Exit status is ignored:
 * a dirty tree is a valid answer here.
 */
beforeAll(() => {
  spawnSync('git', ['update-index', '-q', '--refresh'], {
    cwd: REPO_ROOT,
    stdio: 'ignore',
  });
}, 120_000);

const temporaryDirs: string[] = [];

afterEach(() => {
  for (const dir of temporaryDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeDataDir(): string {
  // Real-pathed: on macOS the temporary folder is a symlink.
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vd-capture-seam-')));
  temporaryDirs.push(dir);

  return dir;
}

/**
 * The argv `runCheck` hands the capture script, taken off a faked `spawn`.
 *
 * Only `spawn` is faked, as `runner.test.ts` states for its own copy:
 * `execFileSync` is what `describeCheckout` reads git with, and stubbing it would
 * hand the container a provenance this repo never claimed — which is one of the
 * things these cases are here to check.
 */
async function argvFromRunner(
  request: Parameters<typeof import('../lib/runner').runCheck>[1],
): Promise<string[]> {
  const started: { command: string; args: string[] }[] = [];

  vi.resetModules();
  const real =
    await vi.importActual<typeof import('node:child_process')>('node:child_process');
  vi.doMock('node:child_process', () => ({
    ...real,
    spawn: (command: string, args: string[]) => {
      started.push({ command, args });
      const child = new EventEmitter() as EventEmitter & {
        stdout: Readable;
        stderr: Readable;
      };
      child.stdout = Readable.from([]);
      child.stderr = Readable.from([]);
      queueMicrotask(() => child.emit('close', 0));

      return child;
    },
  }));

  try {
    const { runCheck } = await import('../lib/runner');
    await runCheck(makeDataDir(), request, () => {});
  } finally {
    vi.doUnmock('node:child_process');
    vi.resetModules();
  }

  // [0] is the Storybook build; [1] is the capture — the same index
  // `runner.test.ts` reads.
  return started[1]?.args ?? [];
}

describe('the argv the runner emits, read by the parser that receives it', () => {
  it('carries the label the capture was asked for', async () => {
    // Arrange
    const argv = await argvFromRunner({ mode: 'capture', label: 'main-2026-08-17' });

    // Act & Assert
    expect(parseArgs(argv).label).toBe('main-2026-08-17');
  });

  it('names a root, a differ and a data directory the script can resolve', async () => {
    // Arrange & Act
    const args = parseArgs(await argvFromRunner({ mode: 'capture', label: 'a-set' }));

    // Assert
    // The script refuses without all four, so this is the shape of "runnable"
    // rather than four separate facts.
    expect(typeof args.root).toBe('string');
    expect(typeof args.differ).toBe('string');
    expect(typeof args['data-dir']).toBe('string');
    expect(typeof args.label).toBe('string');
  });

  /**
   * The defect this seam is named for. The runner sends git's answer as a string;
   * the parser has to read `'false'` as false, and any `--dirty` at all used to
   * read as true.
   */
  it('round-trips the dirty flag as the boolean git meant', async () => {
    // Arrange
    const argv = await argvFromRunner({ mode: 'capture', label: 'a-set' });
    const sent = argv[argv.indexOf('--dirty') + 1];

    // Act & Assert
    expect(['true', 'false']).toContain(sent);
    expect(isDirty(parseArgs(argv).dirty)).toBe(sent === 'true');
  });

  /** One `--filter` per ticked component, collected back into the union
   *  `matchesFilter` reads — a last-one-wins parser would capture a single
   *  component out of a set of five. */
  it('round-trips every filter the reviewer ticked', async () => {
    // Arrange
    const filter = ['Button', 'Badge', 'Prose'];
    const argv = await argvFromRunner({ mode: 'capture', label: 'a-set', filter });

    // Act & Assert
    expect(filtersOf(parseArgs(argv))).toEqual(filter);
  });

  it('asks for the whole corpus when nothing was ticked', async () => {
    // Arrange
    const argv = await argvFromRunner({ mode: 'capture', label: 'a-set', filter: [] });

    // Act & Assert
    // Absent, never an empty list: the differ reads no filter as everything, and
    // a `--filter` with nothing after it would be a flag with no value.
    expect(argv).not.toContain('--filter');
    expect(filtersOf(parseArgs(argv))).toBeUndefined();
  });

  /** A single ticked component is the case a parser collecting into arrays gets
   *  wrong in the other direction — one value must not become one character per
   *  element. */
  it('round-trips a single filter as a list of one', async () => {
    // Arrange
    const argv = await argvFromRunner({
      mode: 'capture',
      label: 'a-set',
      filter: ['Prose'],
    });

    // Act & Assert
    expect(filtersOf(parseArgs(argv))).toEqual(['Prose']);
  });

  // Inventory C3: one `--theme` per review theme ticked, collected back.
  it('round-trips every review theme the reviewer ticked', async () => {
    // Arrange
    const themes = ['jungle', 'space'];
    const argv = await argvFromRunner({ mode: 'capture', label: 'a-set', themes });

    // Act & Assert
    expect(themesOf(parseArgs(argv))).toEqual(themes);
  });

  it('passes no --theme when none was ticked', async () => {
    // Arrange
    const argv = await argvFromRunner({ mode: 'capture', label: 'a-set' });

    // Act & Assert
    expect(argv).not.toContain('--theme');
    expect(themesOf(parseArgs(argv))).toEqual([]);
  });
});

describe('the row a capture writes', () => {
  const meta = { label: 'main-2026-08-17', stories: 154, capturedAt: '2026-08-25' };

  /** The registry the app reads back through zod, so the row is checked against
   *  the same schema rather than against a second description of it. */
  const parsedRow = (args: Parameters<typeof buildSet>[0]) =>
    SetsFileSchema.parse({ sets: [buildSet(args, meta)] }).sets[0];

  it('records the provenance the runner passed', async () => {
    // Arrange
    const args = parseArgs(await argvFromRunner({ mode: 'capture', label: meta.label }));

    // Act
    const row = parsedRow(args);

    // Assert
    expect(row?.label).toBe(meta.label);
    expect(row?.stories).toBe(154);
    expect(row?.sha).toBe(args.sha);
    expect(row?.branch).toBe(args.branch);
  });

  it('parses against the schema the console reads the registry with', async () => {
    // Arrange
    const args = parseArgs(await argvFromRunner({ mode: 'capture', label: meta.label }));

    // Act & Assert
    expect(() => SetsFileSchema.parse({ sets: [buildSet(args, meta)] })).not.toThrow();
  });

  it('says unknown rather than nothing when git could not answer', () => {
    // Act
    const row = parsedRow({});

    // Assert
    expect(row?.sha).toBe('unknown');
    expect(row?.branch).toBe('unknown');
  });

  /** Absent, not false. A capture run by hand did not check the tree, and a row
   *  saying `dirty: false` claims someone looked. */
  it('omits dirty entirely when nothing was passed', () => {
    // Act & Assert
    expect(parsedRow({})).not.toHaveProperty('dirty');
  });

  it.each([
    ['true', true],
    ['false', false],
  ] as const)('records --dirty %s as %s', (sent, expected) => {
    // Act & Assert
    expect(parsedRow({ dirty: sent })?.dirty).toBe(expected);
  });
});

describe('parseArgs on the shapes argv can take', () => {
  it('reads a flag with nothing after it as a switch', () => {
    // Act & Assert
    expect(parseArgs(['--dirty'])).toEqual({ dirty: true });
  });

  it('reads a flag followed by another flag as a switch', () => {
    // Act & Assert
    expect(parseArgs(['--dirty', '--label', 'x'])).toEqual({ dirty: true, label: 'x' });
  });

  it('ignores a bare value with no flag in front of it', () => {
    // Act & Assert
    expect(parseArgs(['stray', '--label', 'x'])).toEqual({ label: 'x' });
  });

  it('collects a repeated flag rather than keeping the last', () => {
    // Act & Assert
    expect(parseArgs(['--filter', 'a', '--filter', 'b', '--filter', 'c']).filter).toEqual(
      ['a', 'b', 'c'],
    );
  });

  it('is empty for empty argv', () => {
    // Act & Assert
    expect(parseArgs([])).toEqual({});
  });
});

/**
 * The guard itself, run rather than reasoned about.
 *
 * Every case above depends on the module importing inert, and the capture depends
 * on it running when node is pointed at it. Both directions are spawned here,
 * because the failure mode on the second one is silent: a guard that does not fire
 * exits 0 having captured nothing, and a job whose exit code is 0 is a job the
 * console reports as succeeded.
 */
describe('the main() guard', () => {
  const runScript = (target: string) =>
    spawnSync(process.execPath, [target], { encoding: 'utf8' });

  it('runs when node is pointed at the file', () => {
    // Act
    const run = runScript(SCRIPT);

    // Assert
    // No argv, so it stops at its own usage check — which it only reaches by
    // having run at all.
    expect(run.stdout).toContain('needs --root, --differ, --data-dir and --label');
    expect(run.status).toBe(2);
  });

  /**
   * The case that was broken when this guard was first written, and the reason it
   * compares real paths.
   *
   * `import.meta.url` is already resolved through symlinks; `process.argv[1]` is
   * the string the caller typed. Compared raw, a checkout reached through a
   * symlink fails the test and the script exits 0 having done nothing — and on
   * macOS every `/tmp` path is exactly that symlink, `/tmp` against `/private/tmp`.
   */
  it('runs when it was reached through a symlink', () => {
    // Arrange
    const link = path.join(makeDataDir(), 'linked-scripts');
    fs.symlinkSync(path.dirname(SCRIPT), link);

    // Act
    const run = runScript(path.join(link, path.basename(SCRIPT)));

    // Assert
    expect(run.stdout).toContain('needs --root, --differ, --data-dir and --label');
    expect(run.status).toBe(2);
  });

  it('does nothing at all when it is imported', () => {
    // Act
    const run = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', `await import(${JSON.stringify(SCRIPT)});`],
      { encoding: 'utf8' },
    );

    // Assert
    expect(run.stdout).toBe('');
    expect(run.status).toBe(0);
  });
});

describe('importing the script', () => {
  /**
   * The property every case above depends on: the module runs nothing on import.
   *
   * `check` reaches for a Storybook build, a browser and the pinned image, so a
   * module that called it at import could not be loaded here at all — which is
   * exactly what kept this seam untested. The guard is `process.argv[1]`, and this
   * is what stops someone helpfully removing it.
   */
  it('captures nothing, and exposes only what it can safely expose', async () => {
    // Act
    const exported = await import('../scripts/capture-set.mjs');

    // Assert
    expect(Object.keys(exported).sort()).toEqual([
      'buildSet',
      'checkOptions',
      'confineWrites',
      'filtersOf',
      'isDirty',
      'ledgerOutputs',
      'loadDiffer',
      'main',
      'parseArgs',
      'requiredArgs',
      'themesOf',
    ]);
  });

  it('leaves the checkout alone', () => {
    // Act & Assert
    // The capture writes into `<dataDir>/sets/`; importing it must not have
    // created one anywhere near this repo.
    expect(fs.existsSync(path.join(REPO_ROOT, 'sets'))).toBe(false);
  });
});

describe('requiredArgs', () => {
  const full = [
    '--root',
    'r',
    '--differ',
    'r/d',
    '--data-dir',
    'data',
    '--label',
    'a-set',
  ];

  it('resolves the three directories and keeps the label', () => {
    // Act & Assert
    expect(requiredArgs(parseArgs(full))).toEqual({
      rootDir: path.resolve('r'),
      differDir: path.resolve('r/d'),
      dataDir: path.resolve('data'),
      label: 'a-set',
    });
  });

  // `--differ` is the one a capture of a served repository cannot guess: without
  // it the script would have no differ to import, and none is assumed.
  it.each(['--root', '--differ', '--data-dir', '--label'])(
    'is null without %s',
    (flag) => {
      // Arrange
      const at = full.indexOf(flag);
      const argv = [...full.slice(0, at), ...full.slice(at + 2)];

      // Act & Assert
      expect(requiredArgs(parseArgs(argv))).toBeNull();
    },
  );

  it('is null for a flag given as a bare switch', () => {
    // Act & Assert
    expect(requiredArgs(parseArgs([...full.slice(0, -1), '--dirty']))).toBeNull();
  });
});

// Inventory C1: torn, portafolio, trucutru and jardinero-gerad tag stories
// `visual-diff:review-only`, shot for a person and never baselined. The console's
// capture is the one place that asks for them; without the option they silently
// stop being captured once the parent serves those repositories.
describe('what the capture asks check for (C1)', () => {
  it('asks for the review-only stories too', () => {
    // Act
    const options = checkOptions('/r', undefined);

    // Assert
    expect(options).toEqual({ rootDir: '/r', includeReviewOnly: true });
  });

  it('passes the filter only when there is one', () => {
    // Act
    const options = checkOptions('/r', ['atoms-button']);

    // Assert
    expect(options).toEqual({
      rootDir: '/r',
      includeReviewOnly: true,
      filter: ['atoms-button'],
    });
  });

  // Inventory C3: shot beside the policy's own themes, never baselined. Absent
  // when none is ticked, so a differ without review themes never sees it.
  it('passes the review themes only when some are ticked', () => {
    // Act
    const none = checkOptions('/r', undefined, []);
    const some = checkOptions('/r', undefined, ['jungle']);

    // Assert
    expect(none).toEqual({ rootDir: '/r', includeReviewOnly: true });
    expect(some).toEqual({
      rootDir: '/r',
      includeReviewOnly: true,
      reviewThemes: ['jungle'],
    });
  });
});

describe('the differ the script runs (D8 (c))', () => {
  /** A differ whose two modules answer who they are, under its own `exports`. */
  function stubDiffer(): string {
    const dir = makeDataDir();
    fs.mkdirSync(path.join(dir, 'lib'));
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        exports: { './commands': './lib/c.mjs', './ledger': './lib/l.mjs' },
      }),
    );
    fs.writeFileSync(path.join(dir, 'lib', 'c.mjs'), "export const whose = 'child';\n");
    fs.writeFileSync(path.join(dir, 'lib', 'l.mjs'), "export const whose = 'child';\n");

    return dir;
  }

  it('imports commands and ledger from the named differ, by its exports', async () => {
    // Act
    const { commands, ledger } = await loadDiffer(stubDiffer());

    // Assert
    expect((commands as unknown as { whose: string }).whose).toBe('child');
    expect((ledger as unknown as { whose: string }).whose).toBe('child');
  });
});

describe('the writes check makes (FR-V4)', () => {
  /** `fs` as the differ's `defaultDeps` hands it over, recording every call. */
  function recordingFs() {
    const calls: [string, string][] = [];
    const fake = {
      readFile: async (file: string) => {
        calls.push(['readFile', file]);
        return '';
      },
      writeFile: async (file: string, _data: string | Uint8Array) => {
        calls.push(['writeFile', file]);
      },
      mkdir: async (dir: string, _options: { recursive: true }) => {
        calls.push(['mkdir', dir]);
      },
      rm: async (file: string, _options: { recursive: true }) => {
        calls.push(['rm', file]);
      },
    };

    return { calls, fake };
  }

  const root = '/trees/pension-imss';
  const artifacts = '/data/pension-imss/visual-diff/artifacts';

  it('moves every write under the served root into the data directory', async () => {
    // Arrange
    const { calls, fake } = recordingFs();
    const confined = confineWrites(fake, root, artifacts);

    // Act
    await confined.mkdir(`${root}/packages/visual-diff/.visual-diff/diffs`, {
      recursive: true,
    });
    await confined.writeFile(
      `${root}/packages/visual-diff/.visual-diff/summary.json`,
      '{}',
    );
    await confined.rm(`${root}/packages/visual-diff/.visual-diff`, { recursive: true });

    // Assert
    expect(calls).toEqual([
      ['mkdir', `${artifacts}/packages/visual-diff/.visual-diff/diffs`],
      ['writeFile', `${artifacts}/packages/visual-diff/.visual-diff/summary.json`],
      ['rm', `${artifacts}/packages/visual-diff/.visual-diff`],
    ]);
  });

  it('leaves reads, and writes already outside the root, where they are', async () => {
    // Arrange
    const { calls, fake } = recordingFs();
    const confined = confineWrites(fake, root, artifacts);

    // Act
    await confined.readFile(
      `${root}/packages/visual-diff/__baselines__/BASELINE_ENV.json`,
    );
    await confined.writeFile('/data/pension-imss/visual-diff/sets/a/x.png', '');
    await confined.writeFile(`${root}-sibling/file`, '');

    // Assert
    expect(calls).toEqual([
      ['readFile', `${root}/packages/visual-diff/__baselines__/BASELINE_ENV.json`],
      ['writeFile', '/data/pension-imss/visual-diff/sets/a/x.png'],
      ['writeFile', `${root}-sibling/file`],
    ]);
  });
});

describe('the ledgers a capture writes beside its shots', () => {
  /** A ledger as the differ builds one, narrowed to what the sidecar and the drift
   *  check read. */
  const ledger = (key: string, px = 16) => ({
    schema: 1 as const,
    key,
    origin: 'document' as const,
    scale: { '--space-4': 16 },
    elements: [
      {
        path: 'ds-btn',
        label: 'button "Keep it open"',
        rect: [0, 0, 100, 40],
        readings: [
          {
            property: 'padding-right',
            px,
            authored: 'var(--space-4)',
            origin: 'regular',
            token: '--space-4',
            verdict: 'token' as const,
          },
        ],
      },
    ],
  });
  const shot = (theme: 'light' | 'dark', extra: Record<string, unknown> = {}) => ({
    key: `organisms__desktop__${theme}__organisms-dialog--open`,
    tier: 'organisms',
    viewport: 'desktop',
    theme,
    id: 'organisms-dialog--open',
    bytes: new Uint8Array([1]),
    ...extra,
  });

  it('writes one sidecar per shot that carries a ledger, named after its key', () => {
    // Arrange
    const captures = [
      shot('light', {
        ledger: ledger('organisms__desktop__light__organisms-dialog--open'),
      }),
      shot('dark'),
    ];

    // Act
    const { files } = ledgerOutputs(captures, ownLedger);

    // Assert
    expect(files.map((file) => file.name)).toEqual([
      'organisms__desktop__light__organisms-dialog--open.ledger.json',
    ]);
  });

  it('writes the empty ledger of a story that declares it draws nothing, and no warning', () => {
    // Arrange
    const empty = (theme: 'light' | 'dark') =>
      shot(theme, {
        ledger: {
          ...ledger(`organisms__desktop__${theme}__organisms-dialog--open`),
          elements: [],
        },
        ledgerWarning: null,
      });
    const captures = [empty('light'), empty('dark')];

    // Act
    const { files, warnings } = ledgerOutputs(captures, ownLedger);

    // Assert
    expect({ files: files.map((file) => file.name), warnings }).toEqual({
      files: [
        'organisms__desktop__light__organisms-dialog--open.ledger.json',
        'organisms__desktop__dark__organisms-dialog--open.ledger.json',
      ],
      warnings: [],
    });
  });

  it('passes on the warning a ledger that could not be recorded left behind', () => {
    // Arrange
    const captures = [
      shot('light', { ledger: null, ledgerWarning: 'token ledger not recorded: x' }),
    ];

    // Act
    const { warnings } = ledgerOutputs(captures, ownLedger);

    // Assert
    expect(warnings).toEqual([
      'organisms__desktop__light__organisms-dialog--open: token ledger not recorded: x',
    ]);
  });

  it('warns when light and dark read different spacing, and decides nothing else', () => {
    // Arrange
    const captures = [
      shot('light', {
        ledger: ledger('organisms__desktop__light__organisms-dialog--open'),
      }),
      shot('dark', {
        ledger: ledger('organisms__desktop__dark__organisms-dialog--open', 17),
      }),
    ];

    // Act
    const { files, warnings } = ledgerOutputs(captures, ownLedger);

    // Assert
    expect({ files: files.length, warnings }).toEqual({
      files: 2,
      warnings: [
        'organisms-dialog--open desktop: light and dark spacing differ at button "Keep it open" padding-right (16px light, 17px dark)',
      ],
    });
  });
});
