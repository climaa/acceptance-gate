/**
 * Reads `origin/main` of a local checkout for the route-state refresh: fetch,
 * the commit, and each app's `app/` file list, straight from git's object store.
 * No checkout, so the working tree is never touched; `execFile` with fixed
 * arguments and no shell; a timeout on every call. Any failure comes back as a
 * sentence for the card, never a throw.
 */
import { execFile } from 'node:child_process';

import type { AppFiles } from './route-refresh.ts';

/** Long enough for a fetch over a slow link, short enough that a hung one gives up. */
export const GIT_TIMEOUT_MS = 30_000;

export type OriginRead =
  { ok: true; commit: string; files: AppFiles } | { ok: false; error: string };

type Run = { ok: true; stdout: string } | { ok: false };

function run(repo: string, args: readonly string[], timeout: number): Promise<Run> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['-C', repo, ...args],
      { timeout, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' },
      (error, stdout) => resolve(error ? { ok: false } : { ok: true, stdout }),
    );
  });
}

const failed = (step: string): OriginRead => ({
  ok: false,
  error: `Could not read origin/main: ${step} failed, so the card keeps the numbers it had.`,
});

async function filesOf(
  repo: string,
  workspace: string,
  timeout: number,
): Promise<string[] | null> {
  const prefix = `${workspace}/app/`;
  const listed = await run(
    repo,
    ['ls-tree', '-r', '-z', '--name-only', 'origin/main', '--', `${workspace}/app`],
    timeout,
  );
  if (!listed.ok) return null;
  return listed.stdout
    .split('\0')
    .filter((file) => file.startsWith(prefix))
    .map((file) => file.slice(prefix.length));
}

/** `git fetch origin main`, then `origin/main`'s commit and each workspace's `app/` files. */
export async function readOriginMain(
  repo: string,
  workspaces: readonly string[],
  timeout: number = GIT_TIMEOUT_MS,
): Promise<OriginRead> {
  const fetched = await run(repo, ['fetch', '--quiet', 'origin', 'main'], timeout);
  if (!fetched.ok) return failed('git fetch origin main');
  const head = await run(repo, ['rev-parse', 'origin/main'], timeout);
  if (!head.ok) return failed('git rev-parse origin/main');
  const files: Record<string, string[]> = {};
  for (const workspace of workspaces) {
    const list = await filesOf(repo, workspace, timeout);
    if (list === null) return failed(`git ls-tree for ${workspace}`);
    files[workspace] = list;
  }
  return { ok: true, commit: head.stdout.trim(), files };
}
