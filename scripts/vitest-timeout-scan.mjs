// @ts-check
//
// Every vitest config extends the root preset (`vitest.shared.mjs`), and none
// writes a `testTimeout` or `hookTimeout` below its floor. The preset says why
// the floor is 20 s; this is the tripwire that keeps a workspace from quietly
// going back to vitest's 5 s, as vitest-control-scan keeps `.only` out.
//
// It reads text, not the resolved config: a `testTimeout` or `hookTimeout`
// whose value is not a number literal is refused rather than passed unjudged,
// and a config that never imports the preset is refused, because it waits
// vitest's defaults whatever it writes.
//
//   node scripts/vitest-timeout-scan.mjs              every vitest config here
//   node scripts/vitest-timeout-scan.mjs <file>...    these files, for checking a copy
//
// Exit 0: every config at or above the floor. 1: one below it, unreadable as a
// number, or not extending the preset. 2: nothing to judge (no config found,
// or a named file missing).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { TIMEOUT_FLOOR_MS } from '../vitest.shared.mjs';

import { WORKSPACE_PARENTS } from './gate/project.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** A workspace's config, and the root's own suites (`vitest.sandcastle.config.mts`). */
const WORKSPACE_CONFIG = /^vitest\.config\.[cm]?[jt]s$/;
const ROOT_CONFIG = /^vitest\.(?:[\w-]+\.)?config\.[cm]?[jt]s$/;

/** `testTimeout: 5_000,` — the key, quoted or not, and its value up to the next
 *  `,` or `}`. */
const TIMEOUT = /\b(testTimeout|hookTimeout)['"]?\s*:\s*([^,}\n]+)/g;

/** `{ testTimeout }` — a shorthand key: its value is written somewhere else. */
const SHORTHAND = /[{,]\s*(testTimeout|hookTimeout)(?=\s*[,}])/g;

/** An import up to its specifier: `import { testTimeout }` configures nothing. */
const IMPORT_CLAUSE = /^\s*import\b[^'"]*/gm;

const NUMBER = /^\d[\d_]*$/;

const PRESET_IMPORT = /from\s+['"](?:\.\.?\/)+vitest\.shared\.mjs['"]/;

/** A whole-line comment: a timeout named there is prose, not configuration. */
const COMMENT_LINE = /^\s*(?:\/\/|\/?\*)/;

/**
 * What is wrong with one timeout as a config writes it; null when it passes.
 *
 * @param {string} key  `testTimeout` or `hookTimeout`.
 * @param {string} value  The source text of its value.
 * @returns {string | null}
 */
function timeoutProblem(key, value) {
  if (!NUMBER.test(value)) {
    return `${key} is \`${value}\`, not a number literal the scan can judge`;
  }
  const ms = Number(value.replaceAll('_', ''));

  return ms < TIMEOUT_FLOOR_MS
    ? `${key} is ${ms} ms, below the preset floor of ${TIMEOUT_FLOOR_MS}`
    : null;
}

/**
 * What is wrong with one config's timeouts, as sentences; none when it passes.
 *
 * @param {string} text  A vitest config.
 * @returns {string[]}
 */
export function timeoutProblems(text) {
  const code = text
    .split('\n')
    .filter((line) => !COMMENT_LINE.test(line))
    .join('\n');

  const config = code.replaceAll(IMPORT_CLAUSE, '');
  const timeouts = [...config.matchAll(TIMEOUT), ...config.matchAll(SHORTHAND)].map(
    ([, key = '', value = key]) => timeoutProblem(key, value.trim()),
  );

  return [
    ...(PRESET_IMPORT.test(code)
      ? []
      : ['does not import the preset from vitest.shared.mjs']),
    ...timeouts.filter((problem) => problem !== null),
  ];
}

/** @param {string} dir @param {RegExp} pattern @returns {string[]} */
function matching(dir, pattern) {
  try {
    return readdirSync(dir)
      .filter((name) => pattern.test(name))
      .map((name) => join(dir, name));
  } catch {
    return [];
  }
}

/** @param {string} dir @returns {string[]} */
function subdirectories(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(dir, entry.name));
  } catch {
    return [];
  }
}

/**
 * Every vitest config under `root`: each workspace's under `WORKSPACE_PARENTS`,
 * and the root's own.
 *
 * @param {string} [root]
 * @returns {string[]}
 */
export function vitestConfigs(root = ROOT) {
  const workspaces = WORKSPACE_PARENTS.flatMap((parent) =>
    subdirectories(join(root, parent)),
  );

  return [
    ...matching(root, ROOT_CONFIG),
    ...workspaces.flatMap((dir) => matching(dir, WORKSPACE_CONFIG)),
  ];
}

/**
 * The scan's exit code and what it prints, for the files named or, when none
 * is, for every config under `root`.
 *
 * @param {string[]} args  The file arguments.
 * @param {string} [root]
 * @returns {{ code: 0 | 1 | 2, message: string }}
 */
export function scan(args, root = ROOT) {
  const files = args.length > 0 ? args.map((file) => resolve(file)) : vitestConfigs(root);
  if (files.length === 0) {
    return {
      code: 2,
      message:
        'vitest-timeout-scan: no vitest config found. A scan that reads nothing proves nothing',
    };
  }

  const missing = files.filter((file) => !existsSync(file));
  if (missing.length > 0) {
    const names = missing.map((file) => relative(root, file)).join(', ');

    return { code: 2, message: `vitest-timeout-scan: no such file ${names}` };
  }

  const findings = files.flatMap((file) =>
    timeoutProblems(readFileSync(file, 'utf8')).map(
      (problem) => `  ${relative(root, file)} — ${problem}`,
    ),
  );
  if (findings.length > 0) {
    const summary =
      `vitest-timeout-scan: ${findings.length} problem(s). Extend vitest.shared.mjs and ` +
      `wait at least ${TIMEOUT_FLOOR_MS} ms; raise a timeout, never lower it`;

    return { code: 1, message: [...findings, summary].join('\n') };
  }

  return {
    code: 0,
    message: `vitest-timeout-scan: ${files.length} config(s), every timeout at or above ${TIMEOUT_FLOOR_MS} ms`,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { code, message } = scan(process.argv.slice(2));
  if (code === 0) console.log(message);
  else console.error(message);
  process.exitCode = code;
}
