import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The note's body reads the tree from the process's own directory, which here is
// this checkout and not the throwaway repository.
vi.mock('../gate/receipt.mjs', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  noteFor: () => 'the receipt',
}));

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { recordReceipt } from '../gate/receipt-record.mjs';

/**
 * The receipt a passing run writes on HEAD, in a real throwaway repository. What
 * it prints has to match what git kept: a receipt announced and not written is
 * the false claim the receipt exists to prevent.
 */
describe('recordReceipt', () => {
  let repo: string;
  let out: string;

  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();

  const receipts = () => git('notes', '--ref=gate', 'list');

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'gate-receipt-record-'));
    git('init', '--quiet');
    git('config', 'user.name', 'Gate Test');
    git('config', 'user.email', 'gate@test.invalid');
    git('commit', '--quiet', '--allow-empty', '-m', 'fixture');
    out = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      out += String(chunk);
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(repo, { recursive: true, force: true });
  });

  it('writes the receipt on HEAD and says so', () => {
    // Arrange
    const sha = git('rev-parse', 'HEAD');

    // Act
    recordReceipt(repo, 'full', { waitedMs: 0, ranMs: 1 });

    // Assert
    expect(git('notes', '--ref=gate', 'show', sha)).toBe('the receipt');
    expect(out).toBe(`  receipt written for ${sha.slice(0, 7)} (full)\n`);
  });

  it('writes none on a dirty tree', () => {
    // Arrange
    writeFileSync(join(repo, 'uncommitted'), '');

    // Act
    recordReceipt(repo, 'fast', { waitedMs: 0, ranMs: 1 });

    // Assert
    expect(receipts()).toBe('');
    expect(out).toContain('no receipt written: the working tree is dirty');
  });

  it('says no receipt was written when git refuses the note, with git’s reason', () => {
    // Arrange — the lock git leaves while another process writes the notes ref.
    mkdirSync(join(repo, '.git/refs/notes'), { recursive: true });
    writeFileSync(join(repo, '.git/refs/notes/gate.lock'), '');

    // Act
    recordReceipt(repo, 'fast', { waitedMs: 0, ranMs: 1 });

    // Assert
    expect(receipts()).toBe('');
    expect(out).not.toContain('receipt written for');
    expect(out).toContain('no receipt written: git notes failed');
    expect(out).toContain('gate.lock');
  });
});
