// @ts-check
//
// Runs a heavy command in the machine's gate queue:
//
//   node scripts/gate/with-lock.mjs [--name <text>] [--no-wait] -- <command> [args…]
//
// It takes the lock every gate takes, waiting its turn as a gate does, runs the
// command and exits with its code (`128 + n` for a signal). `--name` is what a gate
// that waits for it reads; without one, the command line. `--no-wait` says who holds
// the lock and exits at once. When to use it is in `lock.mjs`'s header.
//
// A gate the command starts runs under this lock instead of waiting for it, and so
// does another `with-lock.mjs`. Two gates it starts at once are not kept apart.
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { acquire, exitCodeFor, lockPath, release, STOP_SIGNALS } from './lock.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));

const USAGE =
  'usage: node scripts/gate/with-lock.mjs [--name <text>] [--no-wait] -- <command> [args…]';

/**
 * This script's own exits. `held` is `EX_TEMPFAIL`, "try again later": a code the
 * command itself is unlikely to end with. The last two are a shell's.
 */
export const EXIT = { usage: 2, held: 75, notExecutable: 126, notFound: 127 };

/** On stderr, so that the command's stdout is the command's alone.
 *  @param {string} line */
const say = (line) => process.stderr.write(line);

/**
 * @typedef {object} Asked
 * @property {string} name
 * @property {boolean} wait
 * @property {string} file
 * @property {readonly string[]} args
 */

/**
 * What the arguments ask for. Only what comes before the first `--` is this
 * script's; the rest is the command's, untouched. Throws on anything else.
 *
 * @param {readonly string[]} argv
 * @returns {Asked}
 */
export function readArgs(argv) {
  const split = argv.indexOf('--');
  const [file, ...args] = split === -1 ? [] : argv.slice(split + 1);

  if (file === undefined) throw new Error('no command after --');

  const { values } = parseArgs({
    args: argv.slice(0, split),
    options: { name: { type: 'string' }, 'no-wait': { type: 'boolean' } },
  });

  return {
    name: values.name || [file, ...args].join(' '),
    wait: values['no-wait'] !== true,
    file,
    args,
  };
}

/**
 * Run the command to its end and return its exit code.
 *
 * A stop signal is passed on and the command waited for, because the machine is
 * still busy until it ends. Ctrl-C is not passed on: the terminal has already sent
 * it to the command, and a second one makes most runners quit without cleaning up.
 *
 * @param {Asked} asked
 * @returns {Promise<number>}
 */
async function runCommand({ file, args }) {
  /** @type {import('node:child_process').ChildProcess | undefined} */
  let child;

  /** @param {NodeJS.Signals} signal */
  const passOn = (signal) => {
    if (signal === 'SIGINT' && process.stdin.isTTY) return;

    child?.kill(signal);
  };

  for (const signal of STOP_SIGNALS) process.on(signal, passOn);

  try {
    const running = spawn(file, args, { stdio: 'inherit' });

    child = running;

    return await new Promise((done, fail) => {
      running.once('error', fail);
      running.once('exit', (code, signal) =>
        done(signal === null ? (code ?? 1) : exitCodeFor(signal)),
      );
    });
  } catch (error) {
    const { code, message } = /** @type {NodeJS.ErrnoException} */ (error);

    say(`✗ with-lock: ${message}\n`);

    return code === 'ENOENT' ? EXIT.notFound : EXIT.notExecutable;
  } finally {
    for (const signal of STOP_SIGNALS) process.off(signal, passOn);
  }
}

/** @param {readonly string[]} argv @returns {Promise<number>} */
export async function run(argv) {
  let asked;

  try {
    asked = readArgs(argv);
  } catch (error) {
    say(`✗ with-lock: ${/** @type {Error} */ (error).message}\n${USAGE}\n`);

    return EXIT.usage;
  }

  const path = lockPath(process.env);
  const held = acquire({
    path,
    checkout: REPO_ROOT,
    name: asked.name,
    wait: asked.wait,
    write: say,
  });

  if (!held.ok) {
    say(`${held.sentence}; --no-wait, so this one stops.\n`);

    return EXIT.held;
  }

  try {
    return await runCommand(asked);
  } finally {
    release(path);
  }
}

const invoked = process.argv[1] && realpathSync(process.argv[1]);

if (invoked === fileURLToPath(import.meta.url)) {
  process.exitCode = await run(process.argv.slice(2));
}
