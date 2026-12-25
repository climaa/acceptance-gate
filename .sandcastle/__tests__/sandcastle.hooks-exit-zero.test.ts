import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { hooksFor } from '../sandcastle-sandbox-hooks.mts';

// From @ai-hero/sandcastle 0.14.1, createSandbox() rejects when an
// onSandboxReady hook exits non-zero, where before it ignored the code. A hook
// whose last command happens to return 1 on a working setup (a `[ … ] && …`
// that is false, a `grep` that matches nothing) would now fail every sandbox.
// This runs every hook the head-mode sandbox takes, with and without GH_TOKEN,
// and holds each to exit 0. The install hook, the one only worktree mode adds,
// has its own exit-code tests in sandcastle.bounded-install.test.ts.
describe('sandcastle onSandboxReady hooks exit 0 when setup works', () => {
  let home: string;
  let bin: string;

  // `gh` and `git` are stubs, so the GH_TOKEN branch never touches a real
  // credential helper or a real git config.
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'hooks-exit-home-'));
    bin = mkdtempSync(join(tmpdir(), 'hooks-exit-bin-'));
    for (const name of ['gh', 'git']) {
      writeFileSync(join(bin, name), '#!/bin/sh\nexit 0\n');
      chmodSync(join(bin, name), 0o755);
    }
  });

  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
  });

  const exitCodes = (extraEnv: Record<string, string>) =>
    hooksFor('head').sandbox.onSandboxReady.map(
      (hook) =>
        spawnSync('sh', ['-c', hook.command], {
          env: { PATH: `${bin}:${process.env.PATH ?? ''}`, HOME: home, ...extraEnv },
          stdio: 'ignore',
        }).status,
    );

  it('every head-mode hook exits 0 without GH_TOKEN', () => {
    // Arrange
    const env = {};

    // Act
    const codes = exitCodes(env);

    // Assert
    expect(codes).toEqual([0, 0, 0]);
  });

  it('every head-mode hook exits 0 with GH_TOKEN set', () => {
    // Arrange
    const env = { GH_TOKEN: 'test-token' };

    // Act
    const codes = exitCodes(env);

    // Assert
    expect(codes).toEqual([0, 0, 0]);
  });
});
