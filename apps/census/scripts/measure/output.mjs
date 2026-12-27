// The files a run writes, and what it says of the gaps against the ones committed.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import { gapCounts, measurementDiff } from '../../lib/assemble.ts';
import { chartScaleCss } from '../../lib/chart-scale.ts';
import { CHECKOUT_CONFIG } from '../../lib/config.ts';
import { validateHistory, validateMeasurement } from '../../lib/validate.ts';
import { failOn, log, readJson } from './io.mjs';

export function readCommitted(ctx, name) {
  const path = join(ctx.data, name);
  return existsSync(path) ? readJson(path) : undefined;
}

export function report(measurement, before) {
  const counts = gapCounts(measurement.gaps);
  log(`${measurement.gaps.length} gaps at ${measurement.commit.slice(0, 7)}`);
  for (const [kind, n] of Object.entries(counts)) log(`  ${kind.padEnd(22)} ${n}`);
  const diff = measurementDiff(before, measurement);
  log(
    `against the committed measurement: ${diff.opened.length} opened, ${diff.closed.length} closed`,
  );
  for (const id of diff.opened) log(`  + ${id}`);
  for (const id of diff.closed) log(`  - ${id}`);
  for (const id of diff.notConfirmed) log(`  ? ${id}: not confirmed, so not closed`);
  for (const id of diff.notMeasured) log(`  ? ${id}: no longer measured, so not closed`);
}

export function write(ctx, measurement, history) {
  const problems = [
    ...validateMeasurement(measurement, ctx.config).map((p) => `measurement.json ${p}`),
    ...validateHistory(history).map((p) => `history.json ${p}`),
  ];
  failOn(problems, 'nothing was written;');
  writeFileSync(
    join(ctx.data, 'measurement.json'),
    `${JSON.stringify(measurement, null, 2)}\n`,
  );
  writeFileSync(join(ctx.data, 'history.json'), `${JSON.stringify(history, null, 2)}\n`);
  // Beside another checkout's numbers, what it said about itself: whoever reads
  // the two files needs its feature map, or an audit's discovery, to read them.
  if (ctx.elsewhere) {
    const [name, said] = ctx.discovery
      ? ['discovery.json', ctx.discovery]
      : [CHECKOUT_CONFIG, ctx.config];
    writeFileSync(join(ctx.data, name), `${JSON.stringify(said, null, 2)}\n`);
    copyLook(ctx);
  }
}

/**
 * What the checkout looks like, for the app to wear over its own (lib/look.ts):
 * its design system's `tokens.css`, the `fonts.css` beside it and the woff2 they
 * name, copied under `<out>/look/` as they stand at the measured commit. They are
 * its own `packages/ui-extend`'s, or `packages/ui`'s where it has none. A
 * checkout whose tokens live in their own `packages/tokens` workspace (torn)
 * has its `tokens.css` read from there. When those tokens define no chart scale,
 * `charts.css` beside them carries one derived from the accent
 * (lib/chart-scale.ts).
 */
function copyLook(ctx) {
  const own = join(ctx.root, 'packages', 'ui-extend', 'src');
  const shared = join(ctx.root, 'packages', 'ui', 'src');
  const from = existsSync(join(own, 'fonts.css')) ? own : shared;
  const to = join(ctx.data, 'look');
  rmSync(to, { recursive: true, force: true });
  const fonts = join(from, 'fonts');
  const faces = existsSync(fonts)
    ? readdirSync(fonts)
        .filter((name) => name.endsWith('.woff2'))
        .map((name) => `fonts/${name}`)
    : [];
  const tokens = [
    join(own, 'tokens.css'),
    join(shared, 'tokens.css'),
    join(ctx.root, 'packages', 'tokens', 'tokens.css'),
  ];
  const sources = new Map([
    ['tokens.css', tokens.find((file) => existsSync(file))],
    ...['fonts.css', ...faces].map((file) => [file, join(from, file)]),
  ]);
  const files = [...sources].filter(([, source]) => source && existsSync(source));
  if (files.length === 0) return;
  mkdirSync(join(to, 'fonts'), { recursive: true });
  for (const [file, source] of files) writeFileSync(join(to, file), readFileSync(source));
  const tokensCss = sources.get('tokens.css');
  const charts = tokensCss ? chartScaleCss(readFileSync(tokensCss, 'utf8')) : null;
  if (charts !== null) writeFileSync(join(to, 'charts.css'), charts);
}
