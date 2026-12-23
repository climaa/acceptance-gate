// What a run may have done to the developer's own checkout, checked as it ends.
//
// The planner's and the merger's sandboxes bind-mount the real checkout, and a
// worktree shares its `.git/config`, so a git command an agent runs lands on the
// developer's repository. Three have: `core.bare` set true, which breaks every
// later `git status`; a local identity, which misattributes every later commit
// and announces nothing; and commits on the base branch nobody asked for.
//
// The first two have one correct answer, so they are put back. The third is
// reported only: resetting a branch is a decision about somebody's work. A base
// branch that merely moved forward is not reported, since the run fast-forwards
// it to origin itself (refreshBase): only one holding commits origin lacks.

import { spawnSync } from 'node:child_process';
// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { withoutAmbientGit } from '../scripts/gate/git-env.mjs';

/** The settings read before a run and put back after it. */
const SETTINGS = ['core.bare', 'user.name', 'user.email'] as const;

export interface HostState {
  /** Each setting's repository-local value, or null where it is not set. */
  settings: Record<(typeof SETTINGS)[number], string | null>;
  /** The base branch's commit when origin does not hold it, else null. */
  strayBase: string | null;
}

/** Runs the host's git with these arguments: whether it succeeded, and its output. */
export type HostGit = (args: string[]) => { ok: boolean; out: string };

const gitIn =
  (cwd: string): HostGit =>
  (args) => {
    const run = spawnSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: withoutAmbientGit(),
    });
    return { ok: run.status === 0, out: String(run.stdout ?? '').trim() };
  };

function strayBaseOf(git: HostGit, base: string): string | null {
  const tip = git(['rev-parse', '--verify', '--quiet', `refs/heads/${base}`]);
  const origin = `refs/remotes/origin/${base}`;
  // With no such branch, or no origin to compare it with, there is nothing to say.
  if (!tip.ok || !git(['rev-parse', '--verify', '--quiet', origin]).ok) return null;
  return git(['merge-base', '--is-ancestor', tip.out, origin]).ok ? null : tip.out;
}

export function readHostState(git: HostGit, base: string): HostState {
  const local = (key: string): string | null => {
    const read = git(['config', '--local', '--get', key]);
    return read.ok ? read.out : null;
  };
  return {
    settings: {
      'core.bare': local('core.bare'),
      'user.name': local('user.name'),
      'user.email': local('user.email'),
    },
    strayBase: strayBaseOf(git, base),
  };
}

const shown = (value: string | null) => value ?? '(unset)';

/** Puts back every setting that moved, and returns one line for each. */
function restoreSettings(git: HostGit, before: HostState, after: HostState): string[] {
  return SETTINGS.filter((key) => before.settings[key] !== after.settings[key]).map(
    (key) => {
      const was = before.settings[key];
      const restored = git(
        was === null
          ? ['config', '--local', '--unset-all', key]
          : ['config', '--local', '--replace-all', key, was],
      ).ok;
      return (
        `host ${key}: ${shown(was)} → ${shown(after.settings[key])}, ` +
        (restored ? 'put back' : 'could NOT be put back')
      );
    },
  );
}

/**
 * Reads the checkout now and returns the check to run when the process exits: it
 * puts the settings back and returns what moved, nothing when nothing did.
 */
export function watchHost(cwd: string, base: string, git: HostGit = gitIn(cwd)) {
  const before = readHostState(git, base);

  return (): string[] => {
    const after = readHostState(git, base);
    const lines = restoreSettings(git, before, after);
    if (after.strayBase !== null && after.strayBase !== before.strayBase) {
      lines.push(
        `host ${base} is at ${after.strayBase.slice(0, 7)}, a commit origin/${base} ` +
          'does not hold; left for you to decide',
      );
    }
    return lines;
  };
}
