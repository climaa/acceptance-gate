// @ts-check
//
// Verifying one commit: the part of the gate that `pre-push.mjs` (the hook) and
// `push.mjs` (`pnpm push`) share. A commit whose tree already carries a receipt
// passes as it is; any other is run through `run.mjs` and, green, gets its
// receipt. Whichever of the two asks first pays for the gate, and the other
// finds the receipt.
import { execFileSync, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { withoutAmbientGit } from './git-env.mjs';
import {
  NOTES_REF,
  noteFor,
  publish,
  readReceipt,
  readTimings,
  TIMINGS_ENV,
  treeOf,
} from './receipt.mjs';
import { inSandbox } from './sandbox.mjs';
import { runnerArgs } from './worktree.mjs';

const RUNNER = fileURLToPath(new URL('./run.mjs', import.meta.url));

/** @param {string} command @param {readonly string[]} args @returns {string} */
const git = (command, args) =>
  execFileSync('git', [command, ...args], { encoding: 'utf8' }).trim();

/** @param {string} sha @returns {boolean} */
function alreadyVerified(sha) {
  // The tree, not the commit: a rebase that changes only a message or a parent
  // leaves the tree the gate actually checked untouched.
  return readReceipt(sha)?.tree === treeOf(sha);
}

/** @param {string} sha @param {string | undefined} remote @returns {boolean} */
export function verify(sha, remote) {
  if (alreadyVerified(sha)) {
    process.stdout.write(`gate: ${sha.slice(0, 7)} already verified\n`);

    return true;
  }

  // In the Sandcastle sandbox the runner skips e2e (`sandbox.mjs`), so its green
  // is not the gate's, and a receipt written from it would vouch for an e2e that
  // never ran. A commit the host has not verified is refused here, as the e2e
  // the sandbox cannot run would have refused it. The host never takes this path.
  if (inSandbox(process.env)) {
    process.stdout.write(
      `gate: ${sha.slice(0, 7)} has no receipt, and this Sandcastle sandbox ` +
        `cannot run e2e — the host push verifies it\n`,
    );

    return false;
  }

  const head = git('rev-parse', ['HEAD']);
  const clean = git('status', ['--porcelain']) === '';
  // Only reach for a worktree when the working tree is not the commit being
  // pushed. The common case — pushing what you are sitting on, with nothing
  // uncommitted — stays a plain run, and turbo's cache makes it proportional
  // to what changed.
  const at = runnerArgs(sha, { head, clean });

  if (sha === head && !clean) {
    process.stdout.write(
      `gate: uncommitted changes here, so ${sha.slice(0, 7)} is verified in a worktree of its own\n`,
    );
  }
  // The runner must not inherit this hook's GIT_DIR: everything it starts
  // would then run git against the repository being pushed, whatever directory
  // it was pointed at (#163).
  // The runner writes how long it waited for the machine's gate lock and how
  // long it ran here, so the receipt below can keep the two apart.
  const timingsFile = join(tmpdir(), `gate-timings-${process.pid}-${sha}.json`);
  const result = spawnSync('node', [RUNNER, ...at], {
    stdio: 'inherit',
    env: { ...withoutAmbientGit(), [TIMINGS_ENV]: timingsFile },
  });
  const timings = readTimings(timingsFile);

  rmSync(timingsFile, { force: true });

  if (result.status !== 0) return false;

  execFileSync('git', [
    'notes',
    `--ref=${NOTES_REF}`,
    'add',
    '-f',
    '-m',
    // The hook runs the fast tier, and the receipt now says so rather than
    // leaving `--verify` to imply more than was checked.
    noteFor(sha, 'fast', timings),
    sha,
  ]);
  // And to the remote, so the receipt is readable by someone other than the
  // machine that wrote it. Best effort — see `publish`.
  publish(remote);

  return true;
}

/**
 * The commit a pushed sha names. An annotated tag's sha is the tag object, which
 * carries no receipt: the receipt sits on the commit it points at, and so does the
 * tree the gate checked. Anything that does not peel to a commit is kept as it is.
 *
 * @param {string} sha
 * @returns {string}
 */
export function commitOf(sha) {
  const peeled = spawnSync(
    'git',
    ['rev-parse', '--verify', '--quiet', `${sha}^{commit}`],
    {
      encoding: 'utf8',
    },
  );

  return peeled.status === 0 ? peeled.stdout.trim() : sha;
}
