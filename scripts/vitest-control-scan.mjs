// @ts-check
//
// The unit tests carry no Vitest control vocabulary: the rule the Gherkin lanes
// enforce for `@skip`, `@only` and friends, applied to `describe`, `it`, `test`
// `bench` and `suite`. It is promoted from a child project.
//
// A `.skip` or `.todo` is collected, counted and never run, and the suite stays
// green; a `.only` narrows the run to one test and still exits 0. `skipIf` and
// `runIf` are the same skip with a condition, and modifiers chain on either side
// (`it.only.each`, `describe.concurrent.skip`). None of those is a finding
// anything downstream would notice, so this is the tripwire.
//
// A scan that read nothing is refused, not passed: every `PLUMBING_DIRS` entry
// must hold at least one test file, and so must each workspace that has a
// `vitest.config.*`. A workspace that moves its tests elsewhere turns this red
// rather than silently dropping out of the scan.
//
// The one documented escape is a `// reason: <text>` comment on the same line, or a
// comment line that is only that, directly above the call. The line above is
// there because Prettier moves a trailing comment off a call it wraps, so a
// same-line rule alone would fight the formatter. The escape does not make the
// skip silent: the call is still printed, so whoever reads the
// gate's output sees what is not running and why. It only stops the exit code.
//
//   node scripts/vitest-control-scan.mjs              every scanned test file
//   node scripts/vitest-control-scan.mjs <file>...    these files, for checking a copy
//
// Exit 0: every control call documented. 1: one without a reason. 2: the scan
// could not judge (blind, or a named file unreadable).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { WORKSPACE_PARENTS } from './gate/project.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Where a workspace keeps its tests (`turbo run test`): beside its source, or in a
 *  directory of their own. `apps/e2e` has neither: its lanes are Gherkin, and their
 *  tag checks already refuse the same vocabulary. */
const TEST_HOMES = ['__tests__', 'src'];

/** The repo plumbing's tests (`vitest.sandcastle.config.mts`). */
export const PLUMBING_DIRS = ['scripts/__tests__', '.sandcastle/__tests__'];

/** Where a repository keeps the scripts that are its own rather than core. Read when it
 *  is there; a repository with no script of its own has none. */
export const OWN_TOOLS_DIR = 'tools';

/** `foo.test.ts`, `foo.test.tsx`, `foo.test.mjs`: the suffixes in use here. */
const TEST_FILE = /\.test\.(ts|tsx|mts|mjs)$/;

/** `it.skip(`, `describe.only (`, `it.only.each(`, `test.skipIf(` … at the start
 *  of a line, where a Vitest call sits. Anchored so the same text mid-line, in a
 *  one-line string or after `//` is not a finding; a control call hidden mid-line
 *  is a shape nobody writes. A line inside a template literal or a `/* *\/` block
 *  that starts with one is still a finding: the scan reads lines, not syntax, and
 *  errs towards blocking. `describe.each(` alone is not a control call. */
const CONTROL_CALL =
  /^\s*(describe|it|test|bench|suite)(?:\.\w+)*?\.(skip|todo|only|skipIf|runIf)\s*[.(]/;

/** The escape: a comment on the call's line that gives a reason, not an empty
 *  `reason:`… */
const REASON = /\/\/\s*reason:\s*\S/;

/** …or a line directly above that is nothing but that comment. A reason that
 *  runs over several `//` lines starts with the `reason:` line, so that one sits
 *  directly above the call. */
const REASON_LINE = /^\s*\/\/\s*reason:\s*\S/;

/** What a documented call does to the run, for the line the gate prints. */
const EFFECT = {
  skip: 'not running',
  todo: 'not running',
  only: 'narrowing the run to itself',
  skipIf: 'running only when its condition allows',
  runIf: 'running only when its condition allows',
};

/**
 * Every control call in `text`, with its line and whether the line documents it.
 *
 * @param {string} text  A test file.
 * @returns {{ line: number, call: string, documented: boolean }[]}
 */
export function controlCalls(text) {
  const lines = text.split('\n');

  return lines.flatMap((line, index) => {
    const match = CONTROL_CALL.exec(line);
    if (match === null) return [];

    const documented = REASON.test(line) || REASON_LINE.test(lines[index - 1] ?? '');

    return [{ line: index + 1, call: `${match[1]}.${match[2]}`, documented }];
  });
}

/** A workspace Vitest runs: it carries its own config. */
const VITEST_CONFIG = /^vitest\.config\.[cm]?[jt]s$/;

/** @param {string} dir @returns {boolean} */
function hasVitestConfig(dir) {
  try {
    return readdirSync(dir).some((name) => VITEST_CONFIG.test(name));
  } catch {
    return false;
  }
}

/**
 * Every workspace under `parents`, with its test files.
 *
 * @param {string} root @param {readonly string[]} parents
 * @returns {{ label: string, files: string[], required: boolean }[]}
 */
function workspaces(root, parents) {
  return parents.flatMap((parent) => {
    try {
      return readdirSync(join(root, parent), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => {
          const dir = join(root, parent, entry.name);

          return {
            label: `${parent}/${entry.name}`,
            files: TEST_HOMES.flatMap((home) => testFiles(join(dir, home))),
            required: hasVitestConfig(dir),
          };
        });
    } catch {
      return [];
    }
  });
}

/** Every test file under `dir`, recursively, never descending into a
 *  `node_modules`; none when the directory is absent.
 *  @param {string} dir @returns {string[]} */
function testFiles(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  return entries.flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : testFiles(path);

    return TEST_FILE.test(entry.name) ? [path] : [];
  });
}

/**
 * Every test file the scan reads under `root`, and what the scan is blind to: a
 * plumbing directory, or a workspace with a Vitest config, that holds none. The CLI
 * refuses both.
 *
 * @param {string} [root]
 * @param {readonly string[]} [parents]  The directories whose children are workspaces.
 * @returns {{ files: string[], empty: string[] }}
 */
export function scannedFiles(root = ROOT, parents = WORKSPACE_PARENTS) {
  const sources = [
    ...workspaces(root, parents),
    ...PLUMBING_DIRS.map((label) => ({
      label,
      files: testFiles(join(root, label)),
      required: true,
    })),
  ];

  return {
    // A set: a repository whose own tools are workspaces too names some files twice.
    files: [
      ...new Set([
        ...sources.flatMap(({ files }) => files),
        ...testFiles(join(root, OWN_TOOLS_DIR)),
      ]),
    ],
    empty: sources
      .filter(({ files, required }) => required && files.length === 0)
      .map(({ label }) => label),
  };
}

/** The file arguments, or every scanned file; exits 2 on a blind scan.
 *  @returns {string[]} */
function filesToScan() {
  if (process.argv.length > 2) return process.argv.slice(2).map((file) => resolve(file));

  const { files, empty } = scannedFiles();
  if (empty.length > 0) {
    console.error(
      `vitest-control-scan: no test file under ${empty.join(', ')}. A scan that reads ` +
        `nothing proves nothing; keep them in ${TEST_HOMES.join('/ or ')}/`,
    );
    process.exit(2);
  }

  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = filesToScan();

  const unreadable = files.filter((file) => !existsSync(file));
  if (unreadable.length > 0) {
    console.error(
      `vitest-control-scan: no such file ${unreadable.map((file) => relative(ROOT, file)).join(', ')}`,
    );
    process.exit(2);
  }

  const findings = files.flatMap((file) =>
    controlCalls(readFileSync(file, 'utf8')).map((call) => ({
      ...call,
      file: relative(ROOT, file),
    })),
  );

  for (const { file, line, call, documented } of findings) {
    const effect = EFFECT[/** @type {keyof typeof EFFECT} */ (call.split('.')[1])];
    const note = documented ? `documented with a reason, ${effect}` : 'no reason given';
    console.error(`  ${file}:${line} — ${call}( — ${note}`);
  }

  const undocumented = findings.filter((finding) => !finding.documented);

  if (undocumented.length > 0) {
    console.error(
      `vitest-control-scan: ${undocumented.length} control call(s) without a reason in the unit tests`,
    );
    process.exit(1);
  }

  console.log(
    `vitest-control-scan: ${files.length} test file(s), ${findings.length} control call(s), all documented`,
  );
}
