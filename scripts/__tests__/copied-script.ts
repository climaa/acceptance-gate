// A scratch copy of scripts that find their root from their own path
// (`resolve(dirname(import.meta.url), '..')`): copied with what they import into a
// temporary directory, they read that directory as the repository and nothing of
// this one. Each case makes its own and removes it after.
import { type SpawnSyncReturns, execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { withoutAmbientGit } from '../gate/git-env.mjs';

const REPO = resolve(__dirname, '../..');

export interface CopiedScript {
  root: string;
  put(file: string, text: string): void;
  git(...args: string[]): string;
  run(script: string, ...args: string[]): SpawnSyncReturns<string>;
  remove(): void;
}

/**
 * A temporary directory holding `files`, copied from this repository at the same
 * paths. Real path, not the tmpdir's: a script that compares its `argv[1]` with
 * its own URL would not see it was run through a symlinked tmpdir (macOS).
 */
export function copiedScript(prefix: string, files: string[]): CopiedScript {
  const root = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  // Never the repository a hook was pushing from, and never one above the
  // tmpdir: outside its own repository the child must find none.
  const env = { ...withoutAmbientGit(), GIT_CEILING_DIRECTORIES: dirname(root) };

  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(REPO, file), join(root, file));
  }

  return {
    root,
    put(file, text) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), text);
    },
    git(...args) {
      return execFileSync(
        'git',
        [
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.com',
          '-c',
          'gc.auto=0',
          ...args,
        ],
        { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      );
    },
    run(script, ...args) {
      return spawnSync(process.execPath, [join(root, script), ...args], {
        cwd: root,
        env,
        encoding: 'utf8',
      });
    },
    remove() {
      rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}

/** `git init` and one commit of everything in the directory. */
export function commitAll(copy: CopiedScript): void {
  copy.git('init', '--quiet', '--initial-branch=main');
  copy.git('add', '.');
  copy.git('commit', '--quiet', '--no-verify', '-m', 'seed');
}
