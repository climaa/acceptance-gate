import { resolve } from 'node:path';

import { captureContract, stylesheetContract, viewportContract } from '../contracts';

const SRC = resolve(import.meta.dirname, '..');

captureContract(SRC);
viewportContract(SRC);
stylesheetContract({
  src: SRC,
  sourceOrderOverrides: [['.ds-site-header__brand', '.ds-link']],
  expectedLoops: {
    // The shimmer sweeping a placeholder that stands in for content still loading.
    'atoms/Skeleton/Skeleton.css': '.ds-skeleton',
    // The ring turning while a job the console started is still running.
    'atoms/Spinner/Spinner.css': '.ds-spinner',
  },
});
