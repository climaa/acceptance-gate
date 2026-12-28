// What every stage of a measurement talks to: the log, the exit, JSON and spawned commands.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export const BIG = 256 * 1024 * 1024;

export const log = (line) => process.stderr.write(`census: ${line}\n`);

export const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/** A file's text, or `undefined` when it cannot be read. */
export function readIfAny(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

export function fail(message, code = 1) {
  log(message);
  process.exit(code);
}

/** Exit naming every problem, when there is any. */
export function failOn(problems, what, hint = '') {
  if (problems?.length > 0)
    fail(`${what} ${problems.length} problem(s)${hint}:\n  ${problems.join('\n  ')}`);
}

/** A JSON file a person handed the run, or exit saying it is not JSON. */
export function readJsonOrFail(file) {
  try {
    return readJson(file);
  } catch (error) {
    return fail(`${file} is not JSON: ${error.message}`);
  }
}

/** Run a command; its status and what it printed. `options` adds to spawnSync's, a timeout say. */
export function spawn(ctx, command, args, cwd = ctx.root, env = {}, options = {}) {
  return spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: BIG,
    env: { ...process.env, ...env },
    ...options,
  });
}

/** How a command that exited non-zero reads in the log: its status and the tail of what it printed. */
export function exited(label, result) {
  return `${label} exited ${result.status}\n${(result.stderr || result.stdout).slice(-4000)}`;
}

/** Run a command; its stdout, or exit with what it printed. */
export function run(
  ctx,
  command,
  args,
  cwd = ctx.root,
  { allowExit = false, env = {} } = {},
) {
  const result = spawn(ctx, command, args, cwd, env);
  if (result.status !== 0 && !allowExit) {
    fail(exited(`${command} ${args.join(' ')}`, result));
  }
  return result.stdout;
}
