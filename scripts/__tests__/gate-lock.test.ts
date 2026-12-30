import { type ChildProcess, execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { constants, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { acquire, release } from '../gate/lock.mjs';
// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { readArgs, run as withLockRun } from '../gate/with-lock.mjs';

/**
 * One gate per machine, across checkouts. The runner takes a lock outside every
 * checkout before its first check; a second gate waits, saying once whose turn
 * it is, or refuses at once under `--no-wait`. A lock whose pid is gone is taken
 * over, and the lock is released on every way out, a failing check and SIGINT
 * included. `with-lock.mjs` puts any other command in the same queue.
 *
 * The real runner runs, copied into a throwaway repository beside a stub
 * manifest whose one check is `STUB_COMMAND` (by default it prints `ran-lint`),
 * with `GATE_LOCK` pointing at a file of the test's own.
 */
const GATE_DIR = resolve(__dirname, '../gate');

const STUB_MANIFEST = `
export const CHECKS = [
  { name: 'lint', job: 'checks', command: process.env.STUB_COMMAND ?? 'echo ran-lint', tier: 'fast', why: 'stub' },
];
export const checksFor = () => CHECKS;
`;

const GIT_IDENTITY = {
  GIT_AUTHOR_NAME: 'Gate Test',
  GIT_AUTHOR_EMAIL: 'gate@test.invalid',
  GIT_COMMITTER_NAME: 'Gate Test',
  GIT_COMMITTER_EMAIL: 'gate@test.invalid',
};

const OTHER_CHECKOUT = '/somewhere/else/torn';

describe('the machine-wide gate lock', () => {
  let repo: string;
  let lock: string;
  const children: ChildProcess[] = [];

  const baseEnv = (extra: NodeJS.ProcessEnv = {}) => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ...GIT_IDENTITY,
      GATE_LOCK: lock,
      ...extra,
    };
    for (const name of Object.keys(env)) {
      if (
        name === 'SANDCASTLE_SANDBOX' ||
        /^GIT_(DIR|WORK_TREE|INDEX_FILE)$/.test(name)
      ) {
        delete env[name];
      }
    }
    return env;
  };

  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, encoding: 'utf8', env: baseEnv() }).trim();

  const gateSync = (args: string[] = [], extra: NodeJS.ProcessEnv = {}) =>
    spawnSync('node', [join(repo, 'scripts/gate/run.mjs'), ...args], {
      cwd: repo,
      encoding: 'utf8',
      env: baseEnv(extra),
    });

  /** A script of the gate's, running, with what it prints collected as it comes. */
  const startScript = (
    script: string,
    args: string[],
    {
      checkout = repo,
      extra = {},
    }: { checkout?: string; extra?: NodeJS.ProcessEnv } = {},
  ) => {
    const child = spawn('node', [join(checkout, 'scripts/gate', script), ...args], {
      cwd: checkout,
      env: baseEnv(extra),
      detached: true,
    });
    children.push(child);
    const output = { text: '' };
    child.stdout?.on('data', (chunk) => (output.text += String(chunk)));
    child.stderr?.on('data', (chunk) => (output.text += String(chunk)));
    const exited = new Promise<{ code: number | null }>((done) =>
      child.on('exit', (code) => done({ code })),
    );
    return { child, output, exited };
  };

  const gateAsync = (extra: NodeJS.ProcessEnv = {}) =>
    startScript('run.mjs', [], { extra });

  const withLock = (...args: string[]) =>
    spawnSync('node', [join(repo, 'scripts/gate/with-lock.mjs'), ...args], {
      cwd: repo,
      encoding: 'utf8',
      env: baseEnv(),
      // A child that waits for its own parent would block this process for ever.
      timeout: 15_000,
    });

  const withLockAsync = (...args: string[]) => startScript('with-lock.mjs', args);

  const until = async (condition: () => boolean, timeoutMs = 15_000) => {
    const deadline = Date.now() + timeoutMs;
    while (!condition()) {
      if (Date.now() > deadline) throw new Error('timed out waiting');
      await new Promise((tick) => setTimeout(tick, 50));
    }
  };

  const holdLock = (pid: number, startedAt = new Date(Date.now() - 125_000)) =>
    writeFileSync(
      lock,
      JSON.stringify({
        pid,
        checkout: OTHER_CHECKOUT,
        tier: 'fast',
        startedAt: startedAt.toISOString(),
      }),
    );

  /** A pid that existed and is gone. */
  const deadPid = () => spawnSync('node', ['-e', '0']).pid;

  beforeEach(() => {
    // Real path: macOS's tmpdir is /var/…, a symlink to /private/var/…, and the gate
    // records the checkout as git resolves it.
    repo = realpathSync(mkdtempSync(join(tmpdir(), 'gate-lock-')));
    lock = `${repo}.gate.lock`;
    const gateDir = join(repo, 'scripts/gate');
    mkdirSync(gateDir, { recursive: true });
    for (const file of readdirSync(GATE_DIR).filter((f) => f.endsWith('.mjs'))) {
      copyFileSync(join(GATE_DIR, file), join(gateDir, file));
    }
    writeFileSync(join(gateDir, 'manifest.mjs'), STUB_MANIFEST);
    writeFileSync(join(repo, '.nvmrc'), `${process.version}\n`);
    git('init', '--quiet');
    git('add', '.');
    git('commit', '--quiet', '-m', 'fixture');
  });

  afterEach(() => {
    for (const child of children.splice(0)) {
      if (child.exitCode === null && child.signalCode === null) {
        try {
          process.kill(-(child.pid as number), 'SIGKILL');
        } catch {
          // Already gone.
        }
      }
    }
    rmSync(repo, { recursive: true, force: true });
    rmSync(lock, { force: true });
  });

  it('waits while another gate holds the lock, then runs once it is released', async () => {
    // Arrange
    holdLock(process.pid);
    const gate = gateAsync();
    await until(() => gate.output.text.includes('waits its turn'));
    const ranBeforeRelease = gate.output.text.includes('ran-lint');

    // Act
    unlinkSync(lock);
    const { code } = await gate.exited;

    // Assert
    expect(ranBeforeRelease).toBe(false);
    expect(code).toBe(0);
    expect(gate.output.text).toContain('ran-lint');
    const waitLines = gate.output.text
      .split('\n')
      .filter((line) => line.includes('waits its turn'));
    expect(waitLines).toHaveLength(1);
    expect(waitLines[0]).toMatch(
      `gate: the fast gate in ${OTHER_CHECKOUT} (pid ${process.pid}) ` +
        `has held this machine for 2m0`,
    );
    expect(existsSync(lock)).toBe(false);
  });

  it('records in the receipt how long it waited, apart from how long it ran', async () => {
    // Arrange
    holdLock(process.pid);
    const gate = gateAsync();
    await until(() => gate.output.text.includes('waits its turn'));

    // Act
    unlinkSync(lock);
    await gate.exited;

    // Assert
    const [, annotated] = git('notes', '--ref=gate', 'list').split(/\s+/);
    const receipt = JSON.parse(git('notes', '--ref=gate', 'show', annotated as string));
    expect(receipt.waitedMs).toBeGreaterThan(0);
    expect(receipt.ranMs).toBeGreaterThanOrEqual(0);
    expect(gate.output.text).toMatch(/waited \d+s for the machine's gate lock, ran \d+s/);
  });

  it('keeps the wait apart from the run in the receipt the pre-push hook writes', () => {
    // Arrange
    const head = git('rev-parse', 'HEAD');
    const refLine = `refs/heads/main ${head} refs/heads/main ${'0'.repeat(40)}\n`;

    // Act
    const result = spawnSync('node', [join(repo, 'scripts/gate/pre-push.mjs')], {
      cwd: repo,
      encoding: 'utf8',
      env: baseEnv(),
      input: refLine,
    });

    // Assert
    expect(result.status).toBe(0);
    const receipt = JSON.parse(git('notes', '--ref=gate', 'show', head));
    expect(receipt).toMatchObject({ tier: 'fast', waitedMs: expect.any(Number) });
    expect(receipt.ranMs).toEqual(expect.any(Number));
  });

  it('takes over a stale lock whose pid is gone, and says so', () => {
    // Arrange
    const pid = deadPid();
    holdLock(pid);

    // Act
    const result = gateSync();

    // Assert
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      `gate: took over a stale lock — the fast gate in ${OTHER_CHECKOUT} (pid ${pid}) is gone`,
    );
    expect(result.stdout).toContain('ran-lint');
    expect(existsSync(lock)).toBe(false);
  });

  it('refuses at once under --no-wait, with the same sentence', () => {
    // Arrange
    holdLock(process.pid);
    const held = readFileSync(lock, 'utf8');

    // Act
    const result = gateSync(['--no-wait']);

    // Assert
    expect(result.status).toBe(2);
    expect(result.stdout).toContain(
      `gate: the fast gate in ${OTHER_CHECKOUT} (pid ${process.pid}) has held this machine for 2m0`,
    );
    expect(result.stdout).not.toContain('ran-lint');
    expect(readFileSync(lock, 'utf8')).toBe(held);
  });

  it('records its pid, checkout, tier and start time while it runs', async () => {
    // Arrange
    const gate = gateAsync({ STUB_COMMAND: 'sleep 30' });

    // Act
    await until(() => gate.output.text.includes('→ lint'));
    const holder = JSON.parse(readFileSync(lock, 'utf8'));

    // Assert
    expect(holder).toMatchObject({ pid: gate.child.pid, checkout: repo, tier: 'fast' });
    expect(Date.parse(holder.startedAt)).not.toBeNaN();
  });

  it('releases the lock after a failing check', () => {
    // Arrange
    const env = { STUB_COMMAND: 'exit 1' };

    // Act
    const result = gateSync([], env);

    // Assert
    expect(result.status).toBe(1);
    expect(existsSync(lock)).toBe(false);
  });

  it('releases the lock after SIGINT and stops at the interrupted check', async () => {
    // Arrange
    // Wait for the stub to say it runs, not for `→ lint`: the runner prints that
    // line before `spawnSync` starts the step, and a SIGINT sent in between
    // reached a group the `sleep` had not joined yet, so nothing stopped it and
    // the test timed out under CI load (#966).
    const gate = gateAsync({ STUB_COMMAND: 'echo stub-running && sleep 30' });
    await until(() => gate.output.text.includes('stub-running') && existsSync(lock));

    // Act
    process.kill(-(gate.child.pid as number), 'SIGINT');
    const { code } = await gate.exited;

    // Assert
    expect(code).toBe(130);
    expect(existsSync(lock)).toBe(false);
  });

  it('leaves a lock another gate holds when it exits', () => {
    // Arrange
    holdLock(process.pid);

    // Act
    gateSync(['--no-wait']);

    // Assert
    expect(JSON.parse(readFileSync(lock, 'utf8')).pid).toBe(process.pid);
  });

  describe('held by with-lock.mjs', () => {
    const lockState = `node -e "console.log(require('fs').readFileSync(process.env.GATE_LOCK, 'utf8'))"`;
    /** Says it runs, then stays until it is stopped. */
    const LONG = ['sh', '-c', 'echo command-running && exec sleep 30'];

    it('holds the lock under its name while the command runs, and exits with its code', () => {
      // Arrange
      const command = ['sh', '-c', `${lockState}; exit 7`];

      // Act
      const result = withLock('--name', 'the capture', '--', ...command);

      // Assert
      expect(result.status).toBe(7);
      expect(JSON.parse(result.stdout)).toMatchObject({
        name: 'the capture',
        checkout: repo,
      });
      expect(result.stderr).toBe('');
      expect(existsSync(lock)).toBe(false);
    });

    it('waits its turn behind a gate with the same sentence, then runs', async () => {
      // Arrange
      holdLock(process.pid);
      const queued = withLockAsync('--', 'echo', 'command-ran');
      await until(() => queued.output.text.includes('waits its turn'));
      const ranBeforeRelease = queued.output.text.includes('command-ran');

      // Act
      unlinkSync(lock);
      const { code } = await queued.exited;

      // Assert
      expect(ranBeforeRelease).toBe(false);
      expect(code).toBe(0);
      expect(queued.output.text).toMatch(
        `gate: the fast gate in ${OTHER_CHECKOUT} (pid ${process.pid}) ` +
          `has held this machine for 2m0`,
      );
      expect(queued.output.text).toContain('command-ran');
    });

    it('lets a gate it starts run at once, and keeps the lock after that gate ends', () => {
      // Arrange
      const gate = `node ${join(repo, 'scripts/gate/run.mjs')}`;

      // Act
      const result = withLock(
        '--name',
        'outer',
        '--',
        'sh',
        '-c',
        `${gate}; ${lockState}`,
      );

      // Assert
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('ran-lint');
      expect(result.stdout).not.toContain('waits its turn');
      expect(result.stdout.trim().split('\n').at(-1)).toContain('"name":"outer"');
      expect(existsSync(lock)).toBe(false);
    });

    it('lets a `pnpm push` it starts verify and push without waiting', () => {
      // Arrange
      const remote = `${repo}.remote`;
      git('init', '--quiet', '--bare', remote);
      git('remote', 'add', 'origin', remote);

      try {
        // Act
        const result = withLock(
          '--',
          'node',
          join(repo, 'scripts/gate/push.mjs'),
          'origin',
          'HEAD:refs/heads/pushed',
        );

        // Assert
        expect(result.status).toBe(0);
        expect(result.stdout).toContain('ran-lint');
        expect(result.stdout).not.toContain('waits its turn');
        expect(git('ls-remote', '--heads', remote)).toContain('refs/heads/pushed');
      } finally {
        rmSync(remote, { recursive: true, force: true, maxRetries: 3 });
      }
    });

    it('lets another with-lock it starts run at once', () => {
      // Arrange
      const inner = [
        'node',
        join(repo, 'scripts/gate/with-lock.mjs'),
        '--no-wait',
        '--',
        'echo',
        'inner-ran',
      ];

      // Act
      const result = withLock('--', ...inner);

      // Assert
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('inner-ran');
    });

    it('makes a gate in another checkout wait, naming what holds the lock', async () => {
      // Arrange
      const other = `${repo}-other`;
      cpSync(repo, other, { recursive: true });
      const holder = withLockAsync('--name', 'the nightly capture', '--', ...LONG);
      await until(() => holder.output.text.includes('command-running'));

      try {
        // Act
        const gate = startScript('run.mjs', [], { checkout: other });
        await until(() => gate.output.text.includes('waits its turn'));

        // Assert
        expect(gate.output.text).toContain(
          `gate: the nightly capture in ${repo} (pid ${holder.child.pid}) has held this machine for`,
        );
        expect(gate.output.text).not.toContain('the fast gate');
        expect(gate.output.text).not.toContain('ran-lint');
      } finally {
        rmSync(other, { recursive: true, force: true, maxRetries: 3 });
      }
    });

    it('makes a gate wait whose token is an earlier holder’s', () => {
      // Arrange
      holdLock(process.pid);
      writeFileSync(
        lock,
        JSON.stringify({ ...JSON.parse(readFileSync(lock, 'utf8')), token: 'now' }),
      );

      // Act
      const result = gateSync(['--no-wait'], { GATE_LOCK_TOKEN: 'before' });

      // Assert
      expect(result.status).toBe(2);
      expect(result.stdout).not.toContain('ran-lint');
    });

    it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)(
      'stops the command and releases the lock on %s sent to it alone',
      async (signal) => {
        // Arrange
        const held = withLockAsync('--', ...LONG);
        await until(() => held.output.text.includes('command-running'));

        // Act
        held.child.kill(signal);
        const { code } = await held.exited;

        // Assert
        expect(code).toBe(128 + constants.signals[signal]);
        expect(existsSync(lock)).toBe(false);
      },
    );

    it('keeps the lock until a command that cleans up on a signal has ended', async () => {
      // Arrange
      const cleansUp = `
        process.on('SIGTERM', () => setTimeout(() => {
          console.log('lock-there:' + require('fs').existsSync(process.env.GATE_LOCK));
          process.exit(3);
        }, 300));
        setInterval(() => {}, 1000);
        console.log('command-running');`;
      const held = withLockAsync('--', 'node', '-e', cleansUp);
      await until(() => held.output.text.includes('command-running'));

      // Act
      held.child.kill('SIGTERM');
      const { code } = await held.exited;

      // Assert
      expect(code).toBe(3);
      expect(held.output.text).toContain('lock-there:true');
      expect(existsSync(lock)).toBe(false);
    });

    it('is taken over once it was killed outright, by its name', async () => {
      // Arrange
      const held = withLockAsync('--name', 'the capture', '--', ...LONG);
      await until(() => held.output.text.includes('command-running'));
      process.kill(-(held.child.pid as number), 'SIGKILL');
      await held.exited;

      // Act
      const result = gateSync();

      // Assert
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(
        `gate: took over a stale lock — the capture in ${repo} (pid ${held.child.pid}) is gone`,
      );
    });
  });
});

/** In process, so that coverage sees the command run; the signals are above. */
describe('with-lock.mjs’s exit code', () => {
  let dir: string;
  let lock: string;
  let said: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'gate-with-lock-'));
    lock = join(dir, 'gate.lock');
    said = '';
    vi.stubEnv('GATE_LOCK', lock);
    // Restored with the rest: taking the lock exports its token.
    vi.stubEnv('GATE_LOCK_TOKEN', undefined);
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      said += String(chunk);
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it.each([
    ['the command’s own', ['sh', '-c', 'exit 7'], 7],
    ['128 + n for a command a signal killed', ['sh', '-c', 'kill -KILL $$'], 137],
    ['127 for a command that is not there', ['no-such-command-anywhere'], 127],
    ['126 for one that cannot be run', [tmpdir()], 126],
  ])('is %s, with the lock released', async (_case, command, expected) => {
    // Act
    const code = await withLockRun(['--', ...command]);

    // Assert
    expect(code).toBe(expected);
    expect(existsSync(lock)).toBe(false);
  });

  it('says which command could not be started', async () => {
    // Arrange
    const missing = 'no-such-command-anywhere';

    // Act
    await withLockRun(['--', missing]);

    // Assert
    expect(said).toContain(missing);
  });

  it('is 75 at once under --no-wait, saying who holds the lock', async () => {
    // Arrange
    const ran = join(dir, 'ran');
    const holder = JSON.stringify({
      pid: process.ppid,
      checkout: OTHER_CHECKOUT,
      tier: 'fast',
      startedAt: new Date().toISOString(),
    });
    writeFileSync(lock, holder);

    // Act
    const code = await withLockRun(['--no-wait', '--', 'touch', ran]);

    // Assert
    expect(code).toBe(75);
    expect(said).toContain(
      `gate: the fast gate in ${OTHER_CHECKOUT} (pid ${process.ppid}) has held this machine`,
    );
    expect(existsSync(ran)).toBe(false);
    expect(readFileSync(lock, 'utf8')).toBe(holder);
  });

  it('is 2 with the usage, taking no lock, when no command follows', async () => {
    // Arrange
    const argv = ['--name', 'the capture'];

    // Act
    const code = await withLockRun(argv);

    // Assert
    expect(code).toBe(2);
    expect(said).toContain('usage: node scripts/gate/with-lock.mjs');
    expect(existsSync(lock)).toBe(false);
  });
});

describe('with-lock.mjs’s arguments', () => {
  it('leaves everything after the first -- to the command', () => {
    // Arrange
    const argv = ['--no-wait', '--', 'pnpm', 'test', '--', '--name', 'x'];

    // Act
    const asked = readArgs(argv);

    // Assert
    expect(asked).toEqual({
      name: 'pnpm test -- --name x',
      wait: false,
      file: 'pnpm',
      args: ['test', '--', '--name', 'x'],
    });
  });

  it.each([
    ['no --', ['pnpm', 'test']],
    ['nothing after --', ['--name', 'x', '--']],
    ['--name with no text', ['--name', '--', 'pnpm', 'test']],
    ['an option it does not have', ['--wait', '--', 'pnpm', 'test']],
    ['a word before --', ['pnpm', '--', 'test']],
  ])('refuses %s', (_case, argv) => {
    // Act
    const read = () => readArgs(argv);

    // Assert
    expect(read).toThrow();
  });
});

/**
 * How the lock reads its holder, in process so coverage sees it: `readHolder`
 * is private, so it is driven through `acquire` (a lock it cannot read is taken
 * over as unreadable; one it can read is named in the refusal) and `release`
 * (a missing lock is nobody's to remove).
 */
describe('reading the lock holder', () => {
  let dir: string;
  let lock: string;
  let lines: string[];

  const refuseOrTake = () =>
    acquire({
      path: lock,
      checkout: '/this/checkout',
      tier: 'fast',
      wait: false,
      write: (line: string) => lines.push(line),
    });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'gate-holder-'));
    lock = join(dir, 'gate.lock');
    lines = [];
  });

  afterEach(() => {
    release(lock);
    rmSync(dir, { recursive: true, force: true });
  });

  it('reads a well-formed holder and names it in the refusal', () => {
    // Arrange
    const startedAt = new Date(Date.now() - 65_000).toISOString();
    writeFileSync(
      lock,
      JSON.stringify({
        pid: process.ppid,
        checkout: OTHER_CHECKOUT,
        tier: 'full',
        startedAt,
      }),
    );

    // Act
    const result = refuseOrTake();

    // Assert
    expect(result).toEqual({
      ok: false,
      sentence: expect.stringMatching(
        `^gate: the full gate in ${OTHER_CHECKOUT} \\(pid ${process.ppid}\\) ` +
          'has held this machine for 1m0',
      ),
    });
    expect(lines).toEqual([]);
  });

  it.each([
    ['text that is not JSON', '{not json'],
    ['JSON null', 'null'],
    [
      'a holder without a pid',
      JSON.stringify({ checkout: OTHER_CHECKOUT, tier: 'fast' }),
    ],
    ['a pid that is not an integer', JSON.stringify({ pid: '123', tier: 'fast' })],
  ])('treats %s as unreadable and takes the lock over', (_case, content) => {
    // Arrange
    writeFileSync(lock, content);

    // Act
    const result = refuseOrTake();

    // Assert
    expect(result).toMatchObject({ ok: true });
    expect(lines).toEqual([`gate: took over an unreadable lock at ${lock}\n`]);
    expect(JSON.parse(readFileSync(lock, 'utf8')).pid).toBe(process.pid);
  });

  it('finds no holder when the lock file is gone, and releases nothing', () => {
    // Arrange
    const missing = join(dir, 'never-taken.lock');

    // Act
    release(missing);

    // Assert
    expect(existsSync(missing)).toBe(false);
  });

  it('releases a lock this process holds, read back from the file', () => {
    // Arrange
    refuseOrTake();
    const takenBefore = existsSync(lock);

    // Act
    release(lock);

    // Assert
    expect(takenBefore).toBe(true);
    expect(existsSync(lock)).toBe(false);
  });
});
