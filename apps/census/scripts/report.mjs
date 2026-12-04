#!/usr/bin/env node
// `pnpm census:report --data <dir> --verdict <file.md> --out <file.md>`: lay out
// an audit around the verdict a person wrote (CONTEXT.md, _Auditing_).
//
// `--data` is the `--out` of an audit's `census:measure`, holding
// `measurement.json` and `discovery.json`. `--verdict` is the verdict file: a
// leading `---` block with `top:` (the gap ids that remove the most risk) and
// `limits:` (what the audit does not detect), then its body. The report is
// written to `--out`.
//
// The verdict, its limits and the report are private: they live outside this
// repository and are never committed to it. So a `--verdict` or an `--out`
// inside this repository's tree (`git rev-parse --show-toplevel`, run beside
// this script, symlinks resolved) is refused before anything is read. It reads
// those three files, writes the one, and nothing else. Everything it decides
// lives in `lib/report.ts`; its work is behind `main()`, so importing it runs
// nothing.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { discoverySchema } from '../lib/discover.ts';
import { measurementSchema } from '../lib/measurement.ts';
import { renderReport } from '../lib/report.ts';

const USAGE = 'census:report --data <dir> --verdict <file.md> --out <file.md>';

const log = (line) => process.stderr.write(`census: ${line}\n`);

function fail(message) {
  log(message);
  process.exit(1);
}

/** The value after a required flag, as an absolute path. */
function pathFlag(name) {
  const at = process.argv.indexOf(name);
  const value = at === -1 ? undefined : process.argv[at + 1];
  if (!value || value.startsWith('--')) fail(`${name} is required: ${USAGE}`);
  return resolve(value);
}

/** A path with symlinks resolved as far as it exists, so a link cannot hide one inside the repository. */
function real(path) {
  if (existsSync(path)) return realpathSync(path);
  const parent = dirname(path);
  return parent === path ? path : join(real(parent), basename(path));
}

/** This repository's root, from beside this script; refused when git cannot say. */
function thisRepository() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: dirname(fileURLToPath(import.meta.url)),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return fail(
      "git cannot name this repository's root, so nothing proves the verdict and the report stay outside it",
    );
  }
}

function refuseInside(repository, flag, path) {
  const rel = relative(real(repository), real(path));
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel)))
    fail(
      `${flag} ${path} is inside this repository (${repository}): the verdict and the report are private and never live in it`,
    );
}

function readText(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return fail(`cannot read ${file}`);
  }
}

/** A JSON file its schema accepts, or exit naming every path it refuses. */
function readParsed(file, schema) {
  const text = readText(file);
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return fail(`${file} is not JSON: ${error.message}`);
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    fail(
      `${file} fails its schema:\n  ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ')}`,
    );
  return parsed.data;
}

export function main() {
  const data = pathFlag('--data');
  const verdictFile = pathFlag('--verdict');
  const out = pathFlag('--out');
  const repository = thisRepository();
  refuseInside(repository, '--verdict', verdictFile);
  refuseInside(repository, '--out', out);
  if (real(out) === real(verdictFile))
    fail(`--out ${out} is the verdict itself: the report never overwrites it`);
  const measurement = readParsed(join(data, 'measurement.json'), measurementSchema);
  const discovery = readParsed(join(data, 'discovery.json'), discoverySchema);
  const verdict = readText(verdictFile);
  let report;
  try {
    report = renderReport({ measurement, discovery, verdict });
  } catch (error) {
    fail(`nothing was written: ${error.message}`);
  }
  try {
    writeFileSync(out, report);
  } catch (error) {
    fail(`cannot write ${out}: ${error.message}`);
  }
  log(`wrote ${out}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main();
