import { execFileSync, spawnSync as realSpawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { plannedPush, run } from '../gate/push.mjs';
import { disableAutoGc, removeScratch } from '../../.sandcastle/__tests__/scratch-remote';

/**
 * `pnpm push`: the gate before git opens its connection (Issue #721).
 *
 * git is real, against a throwaway repository named through `GIT_DIR` and
 * `GIT_WORK_TREE`, pushing to a throwaway bare one. The runner is not:
 * `spawnSync('node', [run.mjs, …])` is answered by a stand-in that records what
 * the remote held at that moment, so a test can say the gate ran BEFORE the push.
 */
const runner = vi.hoisted(() => ({
  status: 0 as number | null,
  calls: [] as { args: readonly string[]; remoteHeads: string }[],
  remote: '',
}));

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();

  return {
    ...actual,
    spawnSync: (
      command: string,
      args: readonly string[],
      options: { env?: NodeJS.ProcessEnv },
    ) => {
      if (command !== 'node') return actual.spawnSync(command, args, options as never);

      const remoteHeads = actual
        .spawnSync('git', ['ls-remote', '--heads', runner.remote], { encoding: 'utf8' })
        .stdout.trim();
      runner.calls.push({ args: args.slice(1), remoteHeads });
      const timings = options.env?.GATE_TIMINGS_FILE;
      if (timings !== undefined) {
        writeFileSync(timings, JSON.stringify({ waitedMs: 3, ranMs: 7 }));
      }

      return { status: runner.status };
    },
  };
});

const GIT_ENV = {
  GIT_AUTHOR_NAME: 'Gate Test',
  GIT_AUTHOR_EMAIL: 'gate@test.invalid',
  GIT_COMMITTER_NAME: 'Gate Test',
  GIT_COMMITTER_EMAIL: 'gate@test.invalid',
};

const SCOPED = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'SANDCASTLE_SANDBOX',
  'SC_SKIP_GATE',
  ...Object.keys(GIT_ENV),
];

describe('plannedPush', () => {
  it('keeps the refs that send a commit and names the remote', () => {
    // Arrange
    const porcelain = [
      'To github.com:owner/repo.git',
      ' \trefs/heads/main:refs/heads/main\t1111111..2222222',
      '+\trefs/heads/forced:refs/heads/forced\t3333333...4444444 (forced update)',
      '*\tHEAD:refs/heads/new\t[new branch]',
      'Done',
    ].join('\n');

    // Act
    const planned = plannedPush(porcelain);

    // Assert
    expect(planned).toEqual({
      remote: 'github.com:owner/repo.git',
      sources: ['refs/heads/main', 'refs/heads/forced', 'HEAD'],
    });
  });

  it('skips what hands the hook nothing: up to date, deleted, rejected, and notes', () => {
    // Arrange
    const porcelain = [
      'To ../remote.git',
      '=\trefs/heads/main:refs/heads/main\t[up to date]',
      '-\t:refs/heads/gone\t[deleted]',
      '!\trefs/heads/behind:refs/heads/behind\t[rejected] (non-fast-forward)',
      '*\trefs/notes/gate:refs/notes/gate\t[new reference]',
      'Done',
    ].join('\n');

    // Act
    const planned = plannedPush(porcelain);

    // Assert
    expect(planned.sources).toEqual([]);
  });

  it('names no remote when git printed none', () => {
    // Arrange
    const porcelain = 'Done\n';

    // Act
    const planned = plannedPush(porcelain);

    // Assert
    expect(planned).toEqual({ remote: undefined, sources: [] });
  });
});

describe('run', () => {
  let repo: string;
  let remote: string;
  let saved: Record<string, string | undefined>;
  let out: string;

  const git = (...args: string[]) =>
    realSpawnSync('git', args, { encoding: 'utf8' }).stdout.trim();

  const commit = (message: string) => {
    git('commit', '--quiet', '--allow-empty', '-m', message);
    return git('rev-parse', 'HEAD');
  };

  const remoteTip = (branch: string) =>
    git('ls-remote', '--heads', remote, branch).split(/\s+/)[0] ?? '';

  const addReceipt = (sha: string) =>
    git(
      'notes',
      '--ref=gate',
      'add',
      '-m',
      JSON.stringify({ tree: git('rev-parse', `${sha}^{tree}`) }),
      sha,
    );

  beforeEach(() => {
    saved = Object.fromEntries(SCOPED.map((name) => [name, process.env[name]]));
    for (const name of SCOPED) delete process.env[name];
    repo = mkdtempSync(join(tmpdir(), 'gate-push-'));
    remote = mkdtempSync(join(tmpdir(), 'gate-push-remote-'));
    execFileSync('git', ['init', '--quiet', '--initial-branch=topic', repo]);
    execFileSync('git', ['init', '--quiet', '--bare', remote]);
    disableAutoGc(remote);
    Object.assign(process.env, GIT_ENV, {
      GIT_DIR: join(repo, '.git'),
      GIT_WORK_TREE: repo,
    });
    git('remote', 'add', 'origin', remote);
    runner.status = 0;
    runner.calls = [];
    runner.remote = remote;
    out = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      out += String(chunk);
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    removeScratch(repo);
    removeScratch(remote);
  });

  afterAll(() => {
    vi.doUnmock('node:child_process');
  });

  it('runs the gate before anything reaches the remote, then pushes', () => {
    // Arrange
    const head = commit('unverified');

    // Act
    const code = run(['--quiet', 'origin', 'topic']);

    // Assert
    expect(code).toBe(0);
    expect(runner.calls).toEqual([{ args: [], remoteHeads: '' }]);
    expect(remoteTip('topic')).toBe(head);
  });

  it('publishes the receipt to the remote the push names', () => {
    // Arrange
    const head = commit('published');

    // Act
    run(['--quiet', 'origin', 'topic']);

    // Assert
    const published = realSpawnSync('git', ['notes', '--ref=gate', 'show', head], {
      encoding: 'utf8',
      env: { ...process.env, GIT_DIR: remote, GIT_WORK_TREE: undefined },
    });
    expect(JSON.parse(published.stdout)).toMatchObject({ tier: 'fast' });
  });

  it('pushes nothing when the gate is red', () => {
    // Arrange
    commit('red');
    runner.status = 1;

    // Act
    const code = run(['--quiet', 'origin', 'topic']);

    // Assert
    expect(code).toBe(1);
    expect(runner.calls).toHaveLength(1);
    expect(remoteTip('topic')).toBe('');
  });

  it('pushes a commit that already carries a receipt without running the gate', () => {
    // Arrange
    const head = commit('verified');
    addReceipt(head);

    // Act
    const code = run(['--quiet', 'origin', 'topic']);

    // Assert
    expect(code).toBe(0);
    expect(out).toContain(`gate: ${head.slice(0, 7)} already verified`);
    expect(runner.calls).toEqual([]);
    expect(remoteTip('topic')).toBe(head);
  });

  it('verifies a commit pushed by its sha where it lives, not the working tree', () => {
    // Arrange
    const older = commit('older');
    commit('newer');

    // Act
    const code = run(['--quiet', 'origin', `${older}:refs/heads/merged`]);

    // Assert
    expect(code).toBe(0);
    expect(runner.calls[0]?.args).toEqual(['--at', older]);
    expect(remoteTip('merged')).toBe(older);
  });

  it('runs no gate for a push that sends no commit', () => {
    // Arrange
    const head = commit('landed');
    addReceipt(head);
    run(['--quiet', 'origin', 'topic']);
    runner.calls = [];

    // Act
    const code = run(['--quiet', 'origin', ':refs/heads/topic']);

    // Assert
    expect(code).toBe(0);
    expect(runner.calls).toEqual([]);
    expect(remoteTip('topic')).toBe('');
  });

  it('refuses in git’s own words, before any gate, a push git would refuse', () => {
    // Arrange
    commit('nowhere to go');

    // Act
    const code = run(['--quiet', 'no-such-remote', 'topic']);

    // Assert
    expect(code).not.toBe(0);
    expect(out).toContain('no-such-remote');
    expect(runner.calls).toEqual([]);
  });

  it('verifies nothing under SC_SKIP_GATE=1, as the hook does not', () => {
    // Arrange
    const head = commit('skipped');
    process.env.SC_SKIP_GATE = '1';

    // Act
    const code = run(['--quiet', 'origin', 'topic']);

    // Assert
    expect(code).toBe(0);
    expect(runner.calls).toEqual([]);
    expect(remoteTip('topic')).toBe(head);
  });
});
