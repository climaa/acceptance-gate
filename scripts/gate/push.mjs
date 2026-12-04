// @ts-check
//
// `pnpm push [git push's arguments]`: the gate first, the connection second.
//
// WHY. `git push` opens its connection to the remote and only then runs
// `.husky/pre-push`. A gate that waits minutes for the machine's lock
// (`lock.mjs`) leaves an SSH connection idle for as long, and GitHub closes it:
// the gate ends green, writes its receipt, and the push sends nothing. Seen on
// 19 Nov 2026 in three checkouts with SSH remotes, after waits of 4 to 28
// minutes. A second push landed at once, because the receipt was there.
//
// Measured on 4 Dec 2026 with a hook that only sleeps: over SSH a push whose
// hook took 300 s landed, and one whose hook took 600 s was closed by GitHub at
// 362 s ("Connection to github.com closed by remote host", exit 141, no remote
// branch). Over HTTPS the same 600 s landed, because git makes a new request
// after the hook; so did SSH with `ServerAliveInterval=30`. An SSH setting only
// helps the checkouts that have it, and a gate that never runs inside the
// connection helps every one of them, which is why the fix is this script.
//
// So this script does in one go what that second push did. It asks git what the
// push would send, without the hook and without sending it (`--dry-run
// --no-verify`, a connection of a second or two), verifies each of those commits
// exactly as the hook would (`verify.mjs`), and only then runs the real
// `git push`. The hook still runs there, finds every receipt, and returns at
// once, so the connection is never held open across a gate.
//
// The hook stays the backstop for a bare `git push`: nothing here is a way
// around the gate. A red gate ends this script before any push starts.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { commitOf, verify } from './verify.mjs';

/**
 * One ref git would update, from `git push --porcelain`:
 *
 *   <flag>\t<from>:<to>\t<summary>
 *
 * Only the flags that send a commit are kept: a space (fast-forward), `+`
 * (forced) and `*` (new ref). `=` is up to date, `-` a deletion and `!` a
 * rejection, none of which hands the hook anything to verify.
 */
const SENT = /^[ +*]\t([^:\t]+):(\S+)\t/;

/**
 * What a push would send, read from the dry run's porcelain output.
 *
 * Notes are skipped for the hook's reason: `refs/notes/gate` is the receipt,
 * never something to verify.
 *
 * @param {string} porcelain
 * @returns {{ remote: string | undefined, sources: readonly string[] }}
 */
export function plannedPush(porcelain) {
  const lines = porcelain.split('\n');
  const to = lines.find((line) => line.startsWith('To '));
  const sources = lines
    .map((line) => SENT.exec(line))
    .filter((match) => match !== null && !match[2]?.startsWith('refs/notes/'))
    .map((match) => /** @type {string} */ (match?.[1]));

  return { remote: to?.slice('To '.length).trim() || undefined, sources };
}

/** The real push. git's own output, and the hook's, go straight through.
 *  @param {readonly string[]} args @returns {number} */
function push(args) {
  return spawnSync('git', ['push', ...args], { stdio: 'inherit' }).status ?? 1;
}

/**
 * @param {readonly string[]} args  What follows `git push`.
 * @returns {number}
 */
export function run(args) {
  // The hook's own escape hatch: where it would verify nothing, neither does this.
  if (process.env.SC_SKIP_GATE === '1') return push(args);

  // `--quiet` silences the porcelain lines too, so the dry run goes without it.
  // A push this cannot read (a bundled `-qu`) is still gated: by the hook.
  const loud = args.filter((arg) => arg !== '-q' && arg !== '--quiet');
  const dry = spawnSync(
    'git',
    ['push', '--dry-run', '--porcelain', '--no-verify', ...loud],
    {
      encoding: 'utf8',
    },
  );

  // A push git already refuses (no upstream, a rejected ref, no access) is
  // refused here in its own words, before a gate is spent on it.
  if (dry.status !== 0) {
    process.stdout.write(`${dry.stdout ?? ''}${dry.stderr ?? ''}`);

    return dry.status ?? 1;
  }

  const { remote, sources } = plannedPush(dry.stdout);
  const shas = [...new Set(sources.map(commitOf))];

  if (!shas.every((sha) => verify(sha, remote))) return 1;

  return push(args);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = run(process.argv.slice(2));
}
