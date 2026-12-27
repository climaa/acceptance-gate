// radon's, complexipy's and vulture's reports on the Python of the checkout, through uvx.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { pythonWithoutGenerated } from '../../lib/collect/generated.ts';
import {
  NO_PYTHON,
  pythonFiles,
  readPythonReports,
  withoutLoadedModules,
} from '../../lib/collect/python-health.ts';
import { pythonToolInvocation } from '../../lib/stages.ts';
import { exited, fail, log, spawn } from './io.mjs';
import { isPython } from './workspaces.mjs';

/** The Python tools' versions, run pinned through uvx as fallow is through npx. */
export const PYTHON_TOOLS = { radon: '6.0.1', complexipy: '9.0.0', vulture: '2.16' };

/** Why a Python workspace's Health is unmeasured when uvx cannot be spawned. */
const NO_UVX = 'uvx is not installed';

/** Run one Python tool from `cwd`; what it printed, or `undefined` when uvx is not there to run it. */
function pythonTool(ctx, tool, args, cwd, statuses = [0]) {
  const { command, prefix } = pythonToolInvocation(tool, PYTHON_TOOLS[tool]);
  const result = spawn(ctx, command, [...prefix, ...args], cwd);
  if (result.error?.code === 'ENOENT') return undefined;
  if (!statuses.includes(result.status))
    fail(exited(`${tool} ${args.slice(0, 2).join(' ')}`, result));
  return result.stdout;
}

/**
 * complexipy's JSON. It writes its results and a cache into the directory it runs
 * in unless told otherwise, so both are pointed into the scratch directory. It
 * exits 1 when a function is over its own default ceiling or a file fails to
 * parse, and still writes its results.
 */
function complexipy(ctx, paths, scratch) {
  const output = join(scratch, 'complexipy.json');
  const cache = join(scratch, 'complexipy-cache');
  const flags = ['--output-format', 'json', '--isolated', '--quiet'];
  pythonTool(
    ctx,
    'complexipy',
    [...flags, '--cache-dir', cache, '--output', output, ...paths],
    scratch,
    [0, 1],
  );
  if (!existsSync(output)) fail(`complexipy wrote no ${output}`);
  return readFileSync(output, 'utf8');
}

/**
 * The Python tools' reports over the Python workspaces, or why there are none.
 * Each tool runs once, from the scratch directory, over the absolute paths of
 * the workspaces' tracked `.py` files (lib/collect/python-health.ts,
 * `pythonFiles`): none of them reads the checkout's own `pyproject.toml`,
 * `setup.cfg`, `.python-version` or virtualenv, and nothing is written under
 * --root. What each printed is kept in the scratch directory. vulture exits 3
 * when it finds dead code and 1 on a file it cannot parse, reporting the rest.
 */
export function pythonReports(ctx, list, loads, generated) {
  const scratch = join(ctx.out, 'python');
  mkdirSync(scratch, { recursive: true });
  const files = pythonFiles(
    ctx.tracked('*.py'),
    list.filter(isPython).map((ws) => ws.path),
  );
  if (files.length === 0) return { reports: NO_PYTHON };
  log('radon, complexipy, vulture');
  const paths = files.map((file) => join(ctx.root, file));
  const mi = pythonTool(ctx, 'radon', ['mi', '--json', ...paths], scratch);
  if (mi === undefined) {
    log(`${NO_UVX}: the Python workspaces are unmeasured`);
    return { reason: NO_UVX };
  }
  const outputs = {
    mi,
    cc: pythonTool(ctx, 'radon', ['cc', '--json', ...paths], scratch),
    complexity: complexipy(ctx, paths, scratch),
    vulture: pythonTool(ctx, 'vulture', paths, scratch, [0, 1, 3]),
  };
  writeFileSync(join(scratch, 'radon-mi.json'), outputs.mi);
  writeFileSync(join(scratch, 'radon-cc.json'), outputs.cc);
  writeFileSync(join(scratch, 'vulture.txt'), outputs.vulture);
  const sources = new Map(files.map((f) => [f, ctx.readSource(f)]));
  const read = readPythonReports(outputs, ctx.root, sources);
  return {
    reports: pythonWithoutGenerated(withoutLoadedModules(read, loads.files), generated),
  };
}
