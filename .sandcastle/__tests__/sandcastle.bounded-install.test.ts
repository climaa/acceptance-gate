import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { read, stripComments } from './helpers';
import {
  PNPM_INSTALL_ATTEMPTS,
  PNPM_INSTALL_HOOK,
  PNPM_INSTALL_KILL_AFTER_SECONDS,
  PNPM_INSTALL_TIMED_OUT,
  PNPM_INSTALL_TIMEOUT_SECONDS,
  WORKTREE_PNPM_ENV,
  boundedInstallCommand,
  isInstallTimeout,
} from '../sandcastle-sandbox-hooks.mts';

/**
 * A worktree sandbox's startup `pnpm install` once stalled for over an hour on a
 * slow registry: no sockets, no writes, its 600 s `timeoutMs` long past. The SDK
 * races the hook against a timeout, but the timeout waits on a `docker exec` it
 * cannot interrupt, so the run waited with it. The install therefore bounds
 * itself, retries a timeout once, and fewer parallel fetches keep a slow
 * registry from tripping it.
 */

describe('the worktree sandbox install bounds itself', () => {
  it('gives each attempt 10 minutes, room for the 7 a slow but working install took', () => {
    // Assert
    expect(PNPM_INSTALL_TIMEOUT_SECONDS).toBe(600);
    expect(PNPM_INSTALL_TIMEOUT_SECONDS).toBeGreaterThan(7 * 60);
  });

  it('runs pnpm install under a timeout with a kill-after, twice at most', () => {
    // Assert
    expect(PNPM_INSTALL_ATTEMPTS).toBe(2);
    expect(PNPM_INSTALL_HOOK.command).toBe(
      boundedInstallCommand(
        PNPM_INSTALL_TIMEOUT_SECONDS,
        PNPM_INSTALL_KILL_AFTER_SECONDS,
        PNPM_INSTALL_ATTEMPTS,
      ),
    );
    expect(PNPM_INSTALL_HOOK.command).toContain('CI=true timeout -k 30 600 pnpm install');
  });

  it('ends every attempt, kill-after included, before the hook timeout the SDK cannot enforce', () => {
    // Act
    const worstCaseMs =
      PNPM_INSTALL_ATTEMPTS *
      (PNPM_INSTALL_TIMEOUT_SECONDS + PNPM_INSTALL_KILL_AFTER_SECONDS) *
      1000;

    // Assert
    expect(worstCaseMs).toBeLessThan(PNPM_INSTALL_HOOK.timeoutMs);
  });
});

/**
 * The real command, run in a shell against a fake `pnpm` that hangs on the
 * attempts listed in HANG and otherwise exits with EXIT. Every call appends a
 * line to a log, so the test counts the attempts. Limits are a second, so a
 * hang costs one. Needs GNU `timeout` (or Homebrew's `gtimeout`, linked in as
 * `timeout`); a host with neither skips, and the gate's Linux runs still cover it.
 */
const timeoutBinary = ['timeout', 'gtimeout']
  .map((name) => spawnSync('sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }))
  .map((result) => result.stdout.trim())
  .find((found) => found !== '');

// reason: the command runs GNU timeout, which a stock macOS host lacks
describe.skipIf(timeoutBinary === undefined)('the install with a fake pnpm', () => {
  let bin: string;
  let calls: string;

  beforeEach(() => {
    bin = mkdtempSync(join(tmpdir(), 'bounded-install-'));
    calls = join(bin, 'calls');
    writeFileSync(
      join(bin, 'pnpm'),
      [
        '#!/bin/sh',
        `echo "$CI $*" >> "${calls}"`,
        `n=$(wc -l < "${calls}" | tr -d ' ')`,
        'case " $HANG " in *" $n "*) exec sleep 30;; esac',
        'exit "${EXIT:-0}"',
        '',
      ].join('\n'),
    );
    chmodSync(join(bin, 'pnpm'), 0o755);
    symlinkSync(timeoutBinary!, join(bin, 'timeout'));
  });

  afterEach(() => {
    rmSync(bin, { recursive: true, force: true });
  });

  function install(env: { HANG?: string; EXIT?: string }) {
    const result = spawnSync('sh', ['-c', boundedInstallCommand(1, 1, 2)], {
      env: { PATH: `${bin}:${process.env.PATH ?? ''}`, ...env },
      encoding: 'utf8',
    });
    const attempts = existsSync(calls)
      ? readFileSync(calls, 'utf8').trim().split('\n')
      : [];
    return { code: result.status, stderr: result.stderr, attempts };
  }

  it('kills an install that times out and retries it once, which succeeds', () => {
    // Act
    const { code, stderr, attempts } = install({ HANG: '1' });

    // Assert
    expect(code).toBe(0);
    expect(attempts).toEqual(['true install', 'true install']);
    expect(stderr).toContain('pnpm install timed out after 1s (attempt 1/2)');
    expect(stderr).not.toContain(PNPM_INSTALL_TIMED_OUT);
  });

  it('fails with the timed-out line when the retry times out too', () => {
    // Act
    const { code, stderr, attempts } = install({ HANG: '1 2' });

    // Assert
    expect(code).toBe(124);
    expect(attempts).toHaveLength(2);
    expect(stderr).toContain('(attempt 2/2)');
    expect(stderr.trim().split('\n').at(-1)).toBe(PNPM_INSTALL_TIMED_OUT);
  });

  it('installs once when the first attempt succeeds', () => {
    // Act
    const { code, attempts } = install({});

    // Assert
    expect(code).toBe(0);
    expect(attempts).toHaveLength(1);
  });

  it('does not retry an install that fails on its own, and keeps its exit code', () => {
    // Act
    const { code, stderr, attempts } = install({ EXIT: '1' });

    // Assert
    expect(code).toBe(1);
    expect(attempts).toHaveLength(1);
    expect(stderr).not.toContain('timed out');
  });
});

describe('isInstallTimeout', () => {
  it('recognises the error createSandbox throws when every attempt timed out', () => {
    // Arrange
    const err = new Error(
      `Command failed (exit 124): ${PNPM_INSTALL_HOOK.command}\n` +
        `sandcastle: pnpm install timed out after 600s (attempt 2/2)\n${PNPM_INSTALL_TIMED_OUT}\n`,
    );

    // Assert
    expect(isInstallTimeout(err)).toBe(true);
  });

  it('does not read the command text alone, or a non-error, as a timeout', () => {
    // Arrange
    const err = new Error(
      `Command failed (exit 1): ${PNPM_INSTALL_HOOK.command}\nENOSPC`,
    );

    // Assert
    expect(isInstallTimeout(err)).toBe(false);
    expect(isInstallTimeout(PNPM_INSTALL_TIMED_OUT)).toBe(false);
  });
});

describe('the worktree sandbox fetches four packages at a time', () => {
  it('sets network concurrency through the pnpm_config_ prefix pnpm 11 reads', () => {
    // Assert
    expect(WORKTREE_PNPM_ENV).toEqual({ pnpm_config_network_concurrency: '4' });
  });

  it('passes it to the worktree sandbox, so the agent’s own installs get it too', () => {
    // Arrange
    const source = stripComments(read('sandcastle-worktree-sandbox.mts'));

    // Assert
    expect(source).toMatch(/env:\s*\{[^}]*\.\.\.WORKTREE_PNPM_ENV/);
  });
});
