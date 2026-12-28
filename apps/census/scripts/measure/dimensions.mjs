// Each workspace's four dimensions, from what the stages before this one read.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { unrunnableSuite } from '../../lib/audit-container.ts';
import { codeValue, linesFloor } from '../../lib/collect/code.ts';
import { fileFacts, workspaceHealth } from '../../lib/collect/health.ts';
import { inWorkspace } from '../../lib/collect/process.ts';
import { pythonWorkspaceHealth } from '../../lib/collect/python-health.ts';
import { readJson } from './io.mjs';
import { CODE_FILE } from './suites.mjs';
import { notApplicable, unmeasured } from './values.mjs';
import {
  pageMetadataOf,
  unbuiltVisual,
  visualDimension,
  withBoards,
  withLayoutShift,
  withMayShift,
  withPageMetadata,
  withTileDistances,
} from './visual.mjs';
import { configOf, isPython } from './workspaces.mjs';

const PYTHON_FILE = /\.py$/;

const CONFIG_FILE =
  /(^|\/)(vitest|eslint|next|postcss|playwright)\.config\.[a-z]+$|\.d\.ts$/;

const NO_CODE = notApplicable('code', 'No code');

/** Whether the workspace tracks any code a suite would measure: Python's, in a Python workspace. */
const hasCode = (ctx, ws) =>
  ctx
    .tracked(ws.path)
    .some((f) =>
      isPython(ws) ? PYTHON_FILE.test(f) : CODE_FILE.test(f) && !CONFIG_FILE.test(f),
    );

/** Code where the level runs no suite. */
function untestedCode(ctx, ws) {
  if (!hasCode(ctx, ws)) return NO_CODE;
  return unmeasured('code', `Level ${ctx.level} runs no tests`);
}

/**
 * Why an audit runs no suite of a workspace that has code: its runner is not
 * vitest, or its install failed. `undefined` outside an audit, and for a suite
 * it runs.
 */
function auditUnrun(ctx, ws) {
  if (!ctx.discovery) return undefined;
  return unrunnableSuite(ctx.discovery.tests, ws.path) ?? ctx.installFailed ?? undefined;
}

function codeDimension(ctx, ws, inputs) {
  const { runs, reports, asProcess, blocked } = inputs;
  if (!hasCode(ctx, ws)) return NO_CODE;
  const unrun = auditUnrun(ctx, ws);
  if (unrun) return unmeasured('code', unrun);
  const config = configOf(ctx, ws);
  if (!config) return unmeasured('code', 'No vitest config');
  if (blocked.has(ws.path))
    return unmeasured('code', `Its test prerequisite ${blocked.get(ws.path)} failed`);
  const suite = runs.get(config);
  if (suite.failure) return unmeasured('code', suite.failure);
  if (!suite.measured) return unmeasured('code', `No coverage block in ${config}`);
  const summary = join(suite.dir, 'coverage-summary.json');
  if (!existsSync(summary))
    return unmeasured('code', 'The coverage run wrote no summary');
  const floor = linesFloor(ctx.readSource(config), ws.path);
  return codeValue(readJson(summary), join(ctx.root, ws.path), {
    ...(floor === undefined ? {} : { floor }),
    ...fileFacts(reports, ws.path),
    asProcess: inWorkspace(asProcess, ws.path),
  });
}

/** An app's Acceptance value, with the routes the suite opens when it was run for them. */
function acceptanceDimension(ws, values, visits) {
  const value = values[ws.path];
  if (value) {
    const routes = visits[ws.path];
    return value.state === 'measured' && routes ? { ...value, routes } : value;
  }
  const reason =
    ws.path === 'apps/e2e' ? 'The acceptance suite itself' : 'Not a deployed app';
  return notApplicable('acceptance', reason);
}

/** A workspace's Health: fallow's for JavaScript and TypeScript, the Python tools' for Python. */
function healthDimension(ws, { reports, python }) {
  if (!isPython(ws)) return workspaceHealth(reports, ws);
  if (python.reports === undefined) return unmeasured('health', python.reason);
  return pythonWorkspaceHealth(python.reports, ws);
}

export function measureWorkspaces(ctx, list, inputs) {
  const subjects = {};
  const measured = list.map((ws) => {
    const visual = inputs.storybook
      ? visualDimension(ctx, ws, inputs.stories, inputs.sources)
      : unbuiltVisual(ctx, ws);
    const metadata = pageMetadataOf(ctx, ws);
    visual.value = withLayoutShift(
      withTileDistances(
        withPageMetadata(
          withMayShift(ctx, withBoards(visual.value, ws, inputs.boards), ws),
          metadata,
        ),
        ws,
        inputs.stories,
        inputs.tileScores,
      ),
      ws,
      inputs.shifts,
    );
    subjects[ws.path] = { ...visual.subjects, pageMetadata: metadata };
    return {
      name: ws.name,
      path: ws.path,
      category: ws.category,
      dimensions: {
        code: ctx.stages.suites ? codeDimension(ctx, ws, inputs) : untestedCode(ctx, ws),
        visual: visual.value,
        acceptance: acceptanceDimension(ws, inputs.acceptance, inputs.visits),
        health: healthDimension(ws, inputs),
      },
    };
  });
  return { workspaces: measured, subjects };
}
