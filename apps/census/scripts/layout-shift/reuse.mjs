// When production need not be read again. Its host counts every request, from a cache
// or not, and one night over every published site is tens of thousands of them, so a
// site is read when something changed: its published commit, the measurer, or what the
// measurer is asked. And once a week all the same, for what a page draws from data.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ownReading } from '../../lib/collect/layout-shift.ts';

const CENSUS = fileURLToPath(new URL('../../', import.meta.url));
const DAY = 24 * 60 * 60_000;
/** A reading older than this is taken again, whatever has not changed. */
export const READING_LASTS = 7 * DAY;

/** The library's browser build. Its package exports no path to it, so it is read beside its entry. */
export const LIBRARY = join(
  dirname(createRequire(import.meta.url).resolve('web-vitals/attribution')),
  'web-vitals.attribution.iife.js',
);

/** Everything a figure depends on here: the measurer, its rules, its library and its browser. */
const measurerFiles = () => [
  join(CENSUS, 'scripts/layout-shift.mjs'),
  ...readdirSync(join(CENSUS, 'scripts/layout-shift'))
    .sort()
    .map((name) => join(CENSUS, 'scripts/layout-shift', name)),
  join(CENSUS, 'lib/collect/layout-shift.ts'),
  join(CENSUS, 'lib/collect/route-urls.ts'),
  LIBRARY,
  join(CENSUS, '../../packages/visual-diff/package.json'),
];

/**
 * What a reading was taken with: the measurer's files and what it is asked. In
 * letters, since a secret scanner takes a line of hexadecimal for a key.
 */
export function readingKey(asked, files = measurerFiles()) {
  const hash = createHash('sha256').update(JSON.stringify(asked));
  for (const file of files)
    hash.update(`\0${relative(CENSUS, file)}\0`).update(readFileSync(file));
  return [...hash.digest('hex').slice(0, 16)]
    .map((digit) => String.fromCharCode(97 + parseInt(digit, 16)))
    .join('');
}

/** The `read` of a reading taken now, for the record. */
export const readNow = (key, now) => ({ at: new Date(now).toISOString(), key });

/**
 * The previous reading of production and when it was taken, when it still stands;
 * undefined when production has to be read. A commit nobody states may have changed,
 * and an address over the line that is not confirmed is worth asking for again.
 */
export function standingReading({ previous, published, key, now }) {
  const { commit, read, result } = previous?.production ?? {};
  if (result?.state !== 'measured' || read?.key !== key) return undefined;
  if (published?.commit === undefined || published.commit !== commit) return undefined;
  if (previous.unconfirmed.length > 0) return undefined;
  const age = now - Date.parse(read.at);
  if (age < 0 || age >= READING_LASTS) return undefined;
  return { result: ownReading(result), read };
}
