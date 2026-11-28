import { cacheLife } from 'next/cache';

import { readLook } from '@/lib/look.ts';

/**
 * The measured repository's look (`lib/look.ts`), cached as the views are
 * (`home-view.ts`): it is read off disk beside the measurement, and changes
 * only when that does. `null` with `CENSUS_DATA_DIR` unset, as on every build.
 */
export async function loadLook(): Promise<string | null> {
  'use cache';
  cacheLife('days');
  return readLook();
}
