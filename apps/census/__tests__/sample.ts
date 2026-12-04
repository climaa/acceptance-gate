/**
 * `fixtures/sample/`: the measurement the home's screen stories draw, the tile's
 * figures as far as the schema carries them. Shared by the view-model tests so
 * each one reads the same committed pair the stories do.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { sampleOf } from '@/app/_screens/sample.ts';

const SAMPLE = path.resolve(import.meta.dirname, '..', 'fixtures', 'sample');
const text = (name: string) => readFileSync(path.join(SAMPLE, `${name}.json`), 'utf8');

/** The sample as the stories read it (`app/_screens/sample.ts`). */
export const sample = () =>
  sampleOf({ measurement: text('measurement'), history: text('history') });

/** The sample is measured on 20 Nov 2026 at 17:42 UTC. */
export const SAMPLE_DAY = Date.parse('2026-11-20T17:42:00.000Z');
