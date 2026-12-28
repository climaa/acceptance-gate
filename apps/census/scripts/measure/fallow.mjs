// fallow's reports on the JavaScript and TypeScript of the checkout.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import {
  withoutAcceptedCouplings,
  withoutOwnSheetCouplings,
} from '../../lib/accepted-couplings.ts';
import { withEmptyLists } from '../../lib/collect/empty-lists.ts';
import { fallowGroupings, fallowInvocation } from '../../lib/stages.ts';
import { fail, log, run } from './io.mjs';

export const FALLOW_VERSION = '3.36.0';

/** Whose checkout this run reads (lib/stages.ts, `Checkout`). */
function checkoutKind(ctx) {
  return ctx.discovery ? 'audit' : ctx.elsewhere ? 'elsewhere' : 'own';
}

function fallow(ctx, args) {
  const { command, prefix, suffix } = fallowInvocation(
    checkoutKind(ctx),
    FALLOW_VERSION,
    ctx.inContainer ? 'container' : 'host',
  );
  const parsed = JSON.parse(
    run(ctx, command, [...prefix, ...args, ...suffix, '--format', 'json'], ctx.root, {
      allowExit: true,
    }),
  );
  if (parsed.error) fail(`fallow ${args.join(' ')}: ${parsed.message}`);
  return parsed;
}

function groupsOf(report) {
  return Object.fromEntries(
    report.groups.map((g) => [
      g.key,
      {
        score: g.health_score.score,
        grade: g.health_score.grade,
        penalties: g.health_score.penalties,
      },
    ]),
  );
}

/**
 * fallow's reports without the hidden couplings the config accepts, each stale pair
 * logged, nor those between a component and its own sheet; and the pairs that
 * explained one.
 */
export function acceptedReports(ctx, reports) {
  const read = withoutAcceptedCouplings(reports, ctx.config.acceptedCouplings ?? []);
  for (const line of read.stale) log(`stale, remove it from the config: ${line}`);
  const has = (path) => existsSync(join(ctx.root, path));
  return {
    reports: withoutOwnSheetCouplings(read.reports, has),
    explained: read.explained,
  };
}

/** fallow's reports; `coverage` is the merged map, absent when no suite ran. */
export function fallowReports(ctx, coverage) {
  log('fallow');
  const cov = coverage === undefined ? [] : ['--coverage', coverage];
  const health = fallow(ctx, [
    'health',
    '--score',
    '--hotspots',
    '--targets',
    '--file-scores',
    '--coverage-gaps',
    '--css',
    '--report-only',
    ...cov,
    // fallow refuses a snapshot path outside the directory it analyses, and one
    // inside another checkout would be a file git reports there. Nothing reads it.
    ...(ctx.elsewhere ? [] : ['--save-snapshot', join('.census', 'snapshot.json')]),
  ]);
  return {
    health: withEmptyLists(health),
    complexity: fallow(ctx, [
      'health',
      '--complexity',
      '--max-cognitive',
      '20',
      '--max-cyclomatic',
      '65535',
      '--max-crap',
      '1000000000',
      '--report-only',
    ]),
    dead: fallow(ctx, ['dead-code']),
    boundaries: fallow(ctx, ['list', '--boundaries']),
    dupesMild: fallow(ctx, ['dupes', '--mode', 'mild']),
    dupesSemantic: fallow(ctx, ['dupes', '--mode', 'semantic']),
    groups: Object.assign(
      {},
      ...fallowGroupings(
        checkoutKind(ctx),
        ctx.discovery?.monorepo.workspaces !== 'none',
      ).map((by) =>
        groupsOf(fallow(ctx, ['health', '--score', '--report-only', '--group-by', by])),
      ),
    ),
  };
}
