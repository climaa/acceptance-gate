import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterAll, describe, expect, it, vi } from 'vitest';
import { SERVED_ROOT_ENV, servedRepo } from '../lib/served-repo';

/**
 * The served repository: one resolver for every read of "the repo".
 *
 * The first block is characterization — the parent's own paths, exactly what
 * `repoRoot()` and the old `DESIGN_EXPORTS_DIR` answered before the resolver
 * existed. The second is what a named root changes.
 */

const REPO_ROOT = path.resolve(process.cwd(), '..', '..');
const temporaryDirs: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-served-'));
  temporaryDirs.push(dir);

  return dir;
}

function checkout(): string {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, 'pnpm-workspace.yaml'), 'packages: []\n');

  return dir;
}

afterAll(() => {
  for (const dir of temporaryDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe('servedRepo with nothing named', () => {
  it('answers the parent checkout’s own paths', () => {
    const answer = servedRepo({}, process.cwd());

    expect(answer).toEqual({
      root: REPO_ROOT,
      designsDir: path.join(REPO_ROOT, 'designs', 'exports'),
      baselinesDir: path.join(REPO_ROOT, 'packages', 'visual-diff', '__baselines__'),
      differDir: path.join(REPO_ROOT, 'packages', 'visual-diff'),
      named: false,
    });
  });

  // No checkout: no root and no corpus, as `repoRoot()` answered. The boards stay
  // off the working directory two levels up, as `DESIGN_EXPORTS_DIR` did, because
  // a deployment ships them there whether or not the marker came along.
  it('keeps the boards off the working directory outside every checkout', () => {
    const outside = tempDir();

    expect(servedRepo({}, outside)).toEqual({
      root: null,
      designsDir: path.join(outside, '..', '..', 'designs', 'exports'),
      baselinesDir: null,
      differDir: null,
      named: false,
    });
  });

  it('reads an empty variable as unset', () => {
    expect(servedRepo({ [SERVED_ROOT_ENV]: '' }, process.cwd()).root).toBe(REPO_ROOT);
  });
});

describe('servedRepo with a root named', () => {
  it('answers that checkout’s paths, wherever the console runs', () => {
    const served = checkout();

    expect(servedRepo({ [SERVED_ROOT_ENV]: served }, process.cwd())).toEqual({
      root: served,
      designsDir: path.join(served, 'designs', 'exports'),
      baselinesDir: path.join(served, 'packages', 'visual-diff', '__baselines__'),
      // Where its visual-diff.config.json says its differ is: found by path,
      // whatever the package is called.
      differDir: path.join(served, 'packages', 'visual-diff'),
      named: true,
    });
  });

  it('resolves a relative root', () => {
    const served = checkout();
    const relative = path.relative(process.cwd(), served);

    expect(servedRepo({ [SERVED_ROOT_ENV]: relative }, process.cwd()).root).toBe(served);
  });

  // Never the console's own repository: a variable that names no checkout is no
  // served repository at all.
  it('answers nothing for a directory that is not a checkout', () => {
    expect(servedRepo({ [SERVED_ROOT_ENV]: tempDir() }, process.cwd())).toEqual({
      root: null,
      designsDir: null,
      baselinesDir: null,
      differDir: null,
      named: true,
    });
  });
});

describe('servedRepo’s memo', () => {
  // The default is on every render, so it is memoised — keyed on the variable,
  // so a changed one is answered afresh rather than with the last repository.
  it('follows a change to the variable', () => {
    const served = checkout();

    try {
      expect(servedRepo().root).toBe(REPO_ROOT);

      vi.stubEnv(SERVED_ROOT_ENV, served);
      expect(servedRepo().root).toBe(served);
      expect(servedRepo()).toBe(servedRepo());

      vi.unstubAllEnvs();
      expect(servedRepo().root).toBe(REPO_ROOT);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  // Only the default is memoised: a probe of a root still being built must see
  // the marker the moment it is written.
  it('does not memoise a root it was handed', () => {
    const dir = tempDir();
    const env = { [SERVED_ROOT_ENV]: dir };
    expect(servedRepo(env, process.cwd()).root).toBeNull();

    fs.writeFileSync(path.join(dir, 'pnpm-workspace.yaml'), 'packages: []\n');

    expect(servedRepo(env, process.cwd()).root).toBe(dir);
  });
});
