/**
 * The token contract over this repository's palette and faces. The rules are the shared
 * core's (`@gate/ui/contracts`); what is stated here is what only this repository has.
 */
import { resolve } from 'node:path';

import { tokenContract } from '@gate/ui/contracts';

tokenContract({
  src: resolve(import.meta.dirname, '..'),
  fontTokens: ['--font-display', '--font-sans', '--font-mono', '--font-google'],
  // next/og renders through satori, which reads neither page CSS nor woff2, so the OG
  // route needs a TTF sibling.
  fontDirExemptions: ['og'],
});
